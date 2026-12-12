// @ts-check
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import express, { Router } from "express";
import { createExtensionAuth } from "../middleware/auth.js";
import { deadline, runAnalysis } from "../services/orchestrator.js";
import { analyzeBatchWithAi, analyzeLinkContext } from "../services/aiService.js";
import { listBrands } from "../services/db.js";
import { analyzeLinks, validLinkInput } from "../services/linkAnalysis.js";
import { retrieve } from "../services/ragService.js";
import { analyzeUrl } from "../services/urlAnalyzer.js";
import { assess, score } from "../services/scorer.js";
import { checkBlacklist, checkDbHealth, listScenarios, listTextRules, logCheck, logSms } from "../services/db.js";
import { createAlertCoordinator } from "../services/alertCoordinator.js";
import { isFcmConfigured, sendAlertPush } from "../services/fcmService.js";
import { getAlertSmsStatus, sendAlertSms } from "../services/smsService.js";
import { TranscribeError, transcribeAudio } from "../services/transcribeService.js";
import { ImageScanError, readAnalysisImage } from "../utils/imageInput.js";
import { getRequestMeta, saveRequestMeta } from "../utils/requestCache.js";
import { extractPhonesAndAccounts, extractUrls } from "../utils/textExtract.js";

const parseJson = express.json({ limit: "10mb" });
const sources = new Set(["sidepanel", "contextmenu", "autowatch", "mobile"]);

/** @param {string} raw */
export function normalizeRecipientPhone(raw) {
  const cleaned = raw.trim().replace(/[\s().-]/g, "");
  if (!cleaned) return "";
  if (/^0[35789]\d{8}$/.test(cleaned)) return `+84${cleaned.slice(1)}`;
  if (/^84[35789]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

function readEnvRecipients() {
  return [
    ...new Set(
      (process.env.ALERT_RECIPIENTS ?? "")
        .split(",")
        .map(normalizeRecipientPhone)
        .filter(Boolean),
    ),
  ];
}

/**
 * @param {unknown} body
 * @returns {Promise<{ ok: false, error: string } | { ok: true, image?: import("../utils/imageInput.js").ScanImage }>}
 */
export async function validateAnalyzeInput(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Cần gửi đối tượng JSON." };
  }
  const input = /** @type {Record<string, unknown>} */ (body);
  if (typeof input.source !== "string" || !sources.has(input.source)) {
    return { ok: false, error: "Nguồn quét không hợp lệ." };
  }
  if (input.text !== undefined && (typeof input.text !== "string" || input.text.length > 5000)) {
    return { ok: false, error: "Văn bản phải dài tối đa 5000 ký tự." };
  }
  if (input.url !== undefined) {
    const url = typeof input.url === "string" && input.url.length <= 5000 ? URL.parse(input.url) : null;
    if (!url || !["http:", "https:"].includes(url.protocol)) {
      return { ok: false, error: "Địa chỉ phải dùng HTTP hoặc HTTPS và dài tối đa 5000 ký tự." };
    }
  }
  if (input.imageBase64 !== undefined) {
    try {
      return { ok: true, image: await readAnalysisImage(input.imageBase64) };
    } catch (error) {
      if (error instanceof ImageScanError) return { ok: false, error: error.message };
      throw error;
    }
  }
  if (!input.text?.trim() && !input.url) {
    return { ok: false, error: "Cần văn bản, URL hoặc ảnh để phân tích." };
  }
  return { ok: true };
}

const services = {
  runAnalysis,
  analyzeBatchWithAi,
  retrieve,
  analyzeUrl, analyzeLinkContext, listBrands,
  listScenarios,
  listTextRules,
  checkBlacklist,
  sendAlertSms,
  getAlertSmsStatus,
  sendAlertPush,
  isFcmConfigured,
  transcribeAudio,
  checkDbHealth,
  logCheck,
  logSms,
};

/** @typedef {{ id: number, level: 'RED'|'YELLOW'|'GREEN', confidence: number, scenarioId: string | null, redFlags: string[], advice: string[], summaryForElder: string }} BatchAiItem */

/** @param {Partial<typeof services> & {apiKey?: string, extensionOrigin?: string, ackTimeoutMs?: number, tokenStorePath?: string, autoRedSms?: boolean}} [options] */
export function createDeepAnalysisRouter(options = {}) {
  const deps = { ...services, ...options };
  const { allowExtension, requireApiKey } = createExtensionAuth(options);
  const router = Router();
  const alertCoordinator = createAlertCoordinator({
    sendPush: deps.sendAlertPush,
    sendSms: deps.sendAlertSms,
    getSmsStatus: deps.getAlertSmsStatus,
    logSms: deps.logSms,
    ackTimeoutMs: options.ackTimeoutMs,
    tokenStorePath: options.tokenStorePath,
  });
  /** @type {string[] | null} */
  let runtimeRecipients = null;

  const activeRecipients = () => runtimeRecipients ?? readEnvRecipients();
  const autoRedSms = options.autoRedSms ?? (process.env.AUTO_RED_SMS?.trim() === "true");

  /** @param {string} requestId @param {NonNullable<ReturnType<typeof getRequestMeta>>} meta */
  function registerScan(requestId, meta) {
    if (autoRedSms && meta.level === "RED") {
      const recipients = activeRecipients();
      if (recipients.length) {
        meta.automaticSms = Promise.resolve().then(() => deps.sendAlertSms({
          requestId,
          level: meta.level,
          scenarioName: meta.scenarioName,
          contentHash: meta.hash,
          manual: false,
          recipientsOverride: recipients,
        })).catch(() => ({ triggered: false, status: "failed", recipients: 0 }));
        void meta.automaticSms.then(async sms => {
          if (sms.triggered && await meta.checkLogged) {
            await deps.logSms({ requestId, maskedPhone: "****", status: sms.status });
          }
        }).catch(() => {});
      }
    }
    saveRequestMeta(requestId, meta);
    return meta.automaticSms ? { sms: { status: "pending" } } : {};
  }

  router.all(
    [
      "/health",
      "/analyze",
      "/analyze-batch",
      "/analyze-links",
      "/transcribe",
      "/settings/recipients",
      "/devices/push-token",
      "/alert",
      "/alert/push",
      "/alert/:requestId",
      "/alert/:requestId/ack",
    ],
    allowExtension,
  );

  router.get("/health", async (_request, response) => {
    const dbConfigured = Boolean(
      process.env.SQL_CONNECTION_STRING?.trim() ||
        process.env.SQLSERVER_CONNECTION_STRING?.trim() ||
        ["DB_SERVER", "DB_DATABASE", "DB_USER", "DB_PASSWORD"].every(key => process.env[key]?.trim()),
    );
    const db = dbConfigured
      ? await Promise.race([
          Promise.resolve().then(() => deps.checkDbHealth()).catch(() => "error"),
          sleep(2000, "error", { ref: false }),
        ])
      : "disabled";
    response.json({
      ok: true,
      ai: process.env.GEMINI_API_KEY?.trim() ? "configured" : "disabled",
      device:
        process.env.TEXTBEE_API_KEY?.trim() &&
        process.env.TEXTBEE_DEVICE_ID?.trim() &&
        activeRecipients().length > 0
          ? "online"
          : "offline",
      fcm: deps.isFcmConfigured() ? "configured" : "disabled",
      guardianDevices: alertCoordinator.getTokenCount(),
      db,
    });
  });

  router.post("/devices/push-token", requireApiKey, parseJson, (request, response) => {
    const body = request.body;
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const role = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "guardian";
    const familyCode = typeof body?.familyCode === "string" ? body.familyCode.trim().slice(0, 16) : "";
    const label = typeof body?.label === "string" ? body.label.trim().slice(0, 64) : "";
    if (token.length < 10 || token.length > 512 || (role !== "guardian" && role !== "elder")) {
      return response.status(400).json({ detail: "Token hoặc vai trò thiết bị không hợp lệ." });
    }
    const status = alertCoordinator.registerDeviceToken({ token, role, familyCode, label });
    console.info(`[FCM] register role=${role} familyCode=${familyCode || "-"} label=${label || "-"} activeTokens=${status.activeTokens}`);
    return response.set("Cache-Control", "no-store").json({ ok: true, ...status });
  });

  router.get("/settings/recipients", requireApiKey, (_request, response) => {
    return response.set("Cache-Control", "no-store").json({
      recipients: activeRecipients(),
      custom: runtimeRecipients !== null,
    });
  });

  router.post("/settings/recipients", requireApiKey, parseJson, (request, response) => {
    const rawPhones = request.body?.phones;
    if (!Array.isArray(rawPhones) || rawPhones.some(p => typeof p !== "string")) {
      return response.status(400).json({ detail: "Danh sách số điện thoại không hợp lệ." });
    }
    const normalized = [
      ...new Set(rawPhones.map(normalizeRecipientPhone).filter(Boolean)),
    ];
    if (
      normalized.length > 3 ||
      !normalized.every(phone => /^\+[1-9]\d{7,14}$/.test(phone))
    ) {
      return response.status(400).json({
        detail: "Nhập tối đa 3 số điện thoại hợp lệ (ví dụ: 0912345678 hoặc +84912345678).",
      });
    }
    runtimeRecipients = normalized;
    return response.set("Cache-Control", "no-store").json({
      recipients: runtimeRecipients,
      custom: true,
    });
  });

  router.post("/transcribe", requireApiKey, parseJson, async (request, response) => {
    try {
      const result = await deps.transcribeAudio(request.body ?? {});
      return response.set("Cache-Control", "no-store").json(result);
    } catch (error) {
      if (error instanceof TranscribeError) {
        return response.status(error.status).json({ detail: error.message });
      }
      throw error;
    }
  });

  router.post("/analyze", requireApiKey, parseJson, async (request, response) => {
    const input = request.body;
    const validation = await validateAnalyzeInput(input);
    if (!validation.ok) return response.status(400).json({ detail: validation.error });
    // Forward only the fields in the public contract.
    const { source, text, url, imageBase64 } = input;
    const result = await deps.runAnalysis({ source, text, url, imageBase64, image: validation.image });
    const hash = createHash("sha256")
      .update(JSON.stringify([text?.trim() ?? "", url?.trim() ?? "", imageBase64 ?? ""]))
      .digest("hex");
    const audit = {
      requestId: result.requestId,
      source,
      level: result.level,
      scenarioId: result.scenario?.id ?? null,
      contentHash: hash,
    };
    const checkLogged = Promise.resolve().then(() => deps.logCheck(audit)).then(() => true, () => false);
    const notification = registerScan(result.requestId, {
      level: result.level,
      headline: result.headline,
      scenarioName: result.scenario?.name ?? null,
      hash,
      checkLogged,
    });
    return response.set("Cache-Control", "no-store").json({ ...result, ...notification });
  });

  router.post("/analyze-links", requireApiKey, parseJson, async (request, response) => {
    if (!validLinkInput(request.body)) return response.sendStatus(400);
    const results = await analyzeLinks(request.body, AbortSignal.timeout(4500), deps);
    const links = results.map(result => {
      const requestId = randomUUID();
      const notification = registerScan(requestId, {
        level: result.level === "UNKNOWN" ? "YELLOW" : result.level,
        scenarioName: "Đường link trên Zalo",
        hash: createHash("sha256").update(result.url).digest("hex"),
        checkLogged: Promise.resolve(false),
      });
      return {...result, requestId, ...notification};
    });
    return response.set("Cache-Control","no-store").json({links});
  });

  router.post("/analyze-batch", requireApiKey, parseJson, async (request, response) => {
    const rawItems = request.body?.items;
    if (
      !Array.isArray(rawItems) ||
      rawItems.length === 0 ||
      rawItems.length > 6 ||
      rawItems.some(
        i =>
          !Number.isInteger(i?.id) ||
          typeof i?.text !== "string" ||
          !i.text.trim() ||
          i.text.length > 2000,
      )
    ) {
      return response.status(400).json({ detail: "Cần danh sách từ 1 đến 6 tin nhắn hợp lệ." });
    }
    const items = rawItems.map(({ id, text }) => ({ id: Number(id), text: String(text).trim() }));
    const combined = items.map(i => i.text).join("\n").slice(0, 8000);
    const itemUrlLists = items.map(i => extractUrls(i.text));
    const uniqueUrls = [...new Set(itemUrlLists.flat())].slice(0, 3);

    const blacklistRequests = items.map(/** @returns {Promise<{ hits: import('../types/analysis.js').BlacklistHit[], status: import('../types/analysis.js').CoverageStatus }>} */ async (item, index) => {
      const fields = extractPhonesAndAccounts(item.text);
      const domains = [...new Set(itemUrlLists[index].map(url => new URL(url).hostname.replace(/\.$/, "")))];
      if (!domains.length && !fields.phones.length && !fields.accounts.length) {
        return { hits: [], status: "skipped" };
      }
      try {
        const rows = await deadline(() => deps.checkBlacklist({ domains, ...fields }), 2500);
        return {
          hits: rows.flatMap(({ type, value }) => (
            type === "domain" || type === "phone" || type === "account" ? [{ type, value }] : []
          )),
          status: "ok",
        };
      } catch {
        return { hits: [], status: "error" };
      }
    });

    const [docs, scenarios, urlEntries, localAssessments, itemBlacklistResults] = await Promise.all([
      Promise.resolve().then(() => deps.retrieve(combined, 3)).catch(() => []),
      Promise.resolve().then(() => deps.listScenarios()).catch(() => []),
      Promise.all(
        uniqueUrls.map(u =>
          Promise.resolve()
            .then(() => deps.analyzeUrl(u))
            .then(rep => /** @type {const} */ ([u, rep]))
            .catch(() => /** @type {const} */ ([u, null])),
        ),
      ),
      Promise.all(items.map(i => assess(i.text, deps.listTextRules))),
      Promise.all(blacklistRequests),
    ]);

    const urlMap = new Map(urlEntries);
    /** @type {BatchAiItem[]} */
    let aiItems = [];
    try {
      aiItems = await deps.analyzeBatchWithAi({ items, docs });
    } catch {
      aiItems = [];
    }
    const byId = new Map(aiItems.map(r => [r.id, r]));

    const results = items.map((item, idx) => {
      const aiReport = byId.get(item.id) ?? null;
      const checkedItemUrls = itemUrlLists[idx].filter(u => urlMap.has(u));
      const itemUrlReports = checkedItemUrls.flatMap(u => {
        const rep = urlMap.get(u);
        return rep ? [rep] : [];
      });
      const urlFailed = checkedItemUrls.some(u => !urlMap.get(u));
      const local = localAssessments[idx];
      /** @type {import("../types/analysis.js").Reason[]} */
      const extraReasons = [
        ...local.signals.map((/** @type {string} */ message, /** @type {number} */ i) => ({
          code: `TEXT_RULE_${i + 1}`,
          severity: /** @type {'critical'|'warning'} */ (local.risk === "red" ? "critical" : "warning"),
          message,
        })),
        ...(aiReport?.redFlags ?? []).filter(Boolean).map((message, i) => ({
          code: `AI_FLAG_${i + 1}`,
          severity: /** @type {'warning'|'info'} */ (aiReport?.level === "RED" ? "warning" : "info"),
          message,
        })),
      ];

      /** @type {import('../types/analysis.js').Coverage} */
      const coverage = {
        ai: aiReport ? "ok" : "error",
        url: checkedItemUrls.length ? (urlFailed ? "error" : "ok") : "skipped",
        qr: "skipped",
        ocr: "skipped",
        rag: docs.length ? "ok" : "skipped",
        blacklist: itemBlacklistResults[idx].status,
      };
      const scored = score({
        source: "autowatch",
        coverage,
        blacklistHits: itemBlacklistResults[idx].hits,
        aiReport,
        scenarios,
        urlReports: [...itemUrlReports, { reasons: extraReasons }],
      });

      const advice = [
        ...new Set([...scored.advice, ...(aiReport?.advice ?? []).filter(Boolean)]),
      ];
      const requestId = randomUUID();
      const hash = createHash("sha256").update(JSON.stringify([item.text.trim(), "", ""])).digest("hex");
      const notification = registerScan(requestId, {
        level: scored.level,
        scenarioName: scored.scenario?.name ?? null,
        hash,
        checkLogged: Promise.resolve(false),
      });
      return {
        id: item.id,
        ...scored,
        advice,
        requestId,
        mode: "live",
        source: "autowatch",
        coverage,
        citations: [],
        qr: null,
        ...notification,
      };
    });

    return response.set("Cache-Control", "no-store").json({ results });
  });

  router.post("/alert", requireApiKey, parseJson, async (request, response) => {
    const body = request.body;
    if (
      !body ||
      typeof body.requestId !== "string" ||
      body.confirmed !== true ||
      (body.familyCode !== undefined && (typeof body.familyCode !== "string" || body.familyCode.length > 16)) ||
      Object.keys(body).some(key => key !== "requestId" && key !== "confirmed" && key !== "familyCode")
    ) {
      return response.status(400).json({ detail: "Cần mã yêu cầu và xác nhận gửi." });
    }
    const requestId = body.requestId;
    const meta = getRequestMeta(requestId);
    if (!meta) return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });

    const automatic = await meta.automaticSms;
    if (automatic?.triggered && automatic.status !== "failed") {
      return response.set("Cache-Control", "no-store").json(automatic);
    }
    const result = await alertCoordinator.triggerAlert({
      requestId,
      level: meta.level,
      headline: meta.headline,
      scenarioName: meta.scenarioName,
      contentHash: meta.hash,
      familyCode: typeof body.familyCode === "string" ? body.familyCode : undefined,
      recipientsOverride: runtimeRecipients ?? undefined,
      checkLogged: meta.checkLogged,
    });
    console.info(`[Alert] manual requestId=${requestId} familyCode=${body.familyCode || "-"} status=${result.status} recipients=${result.recipients}`);
    return response.set("Cache-Control", "no-store").json(result);
  });

  router.post("/alert/push", requireApiKey, parseJson, async (request, response) => {
    const body = request.body;
    const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
    const familyCode = typeof body?.familyCode === "string" ? body.familyCode.trim().slice(0, 16) : undefined;
    if (!requestId) {
      return response.status(400).json({ detail: "Cần mã yêu cầu." });
    }
    const meta = getRequestMeta(requestId);
    if (!meta) return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });
    const result = await alertCoordinator.triggerPushOnly({
      requestId,
      level: meta.level,
      headline: meta.headline,
      scenarioName: meta.scenarioName,
      familyCode,
    });
    console.info(`[FCM] auto-push requestId=${requestId} familyCode=${familyCode || "-"} status=${result.status} recipients=${result.recipients}`);
    return response.set("Cache-Control", "no-store").json(result);
  });

  router.post("/alert/:requestId/ack", requireApiKey, (request, response) => {
    const { requestId } = request.params;
    const ack = alertCoordinator.acknowledgeAlert(requestId);
    if (!ack.ok) {
      return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });
    }
    return response.set("Cache-Control", "no-store").json(ack);
  });

  router.get("/alert/:requestId", requireApiKey, async (request, response) => {
    const { requestId } = request.params;
    const meta = getRequestMeta(requestId);
    if (!meta) {
      return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });
    }
    const result = await Promise.resolve()
      .then(() => alertCoordinator.getAlertStatus(requestId))
      .catch(() => ({ status: "unknown" }));
    const automatic = result.status === "unknown" ? await meta.automaticSms : undefined;
    return response.set("Cache-Control", "no-store").json(automatic ?? result);
  });

  return router;
}
