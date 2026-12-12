// @ts-check
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import express, { Router } from "express";
import { createExtensionAuth } from "../middleware/auth.js";
import { runAnalysis } from "../services/orchestrator.js";
import { checkDbHealth, logCheck, logSms } from "../services/db.js";
import { getAlertSmsStatus, sendAlertSms } from "../services/smsService.js";
import { ImageScanError, readAnalysisImage } from "../utils/imageInput.js";
import { getRequestMeta, saveRequestMeta } from "../utils/requestCache.js";

const parseJson = express.json({ limit: "10mb" });
const sources = new Set(["sidepanel", "contextmenu", "autowatch"]);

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

const services = { runAnalysis, sendAlertSms, getAlertSmsStatus, checkDbHealth, logCheck, logSms };

/** @param {Partial<typeof services> & {apiKey?: string, extensionOrigin?: string}} [options] */
export function createDeepAnalysisRouter(options = {}) {
  const deps = { ...services, ...options };
  const { allowExtension, requireApiKey } = createExtensionAuth(options);
  const router = Router();

  router.all(["/health", "/analyze", "/alert", "/alert/:requestId"], allowExtension);
  router.get("/health", async (_request, response) => {
    const dbConfigured = Boolean(process.env.SQL_CONNECTION_STRING?.trim() ||
      process.env.SQLSERVER_CONNECTION_STRING?.trim() ||
      ["DB_SERVER", "DB_DATABASE", "DB_USER", "DB_PASSWORD"].every(key => process.env[key]?.trim()));
    const db = dbConfigured ? await Promise.race([
      Promise.resolve().then(() => deps.checkDbHealth()).catch(() => "error"),
      sleep(2000, "error", { ref: false }),
    ]) : "disabled";
    response.json({
      ok: true,
      ai: process.env.GEMINI_API_KEY?.trim() ? "configured" : "disabled",
      device: process.env.TEXTBEE_API_KEY?.trim() && process.env.TEXTBEE_DEVICE_ID?.trim() &&
        process.env.ALERT_RECIPIENTS?.trim() ? "online" : "offline",
      db,
    });
  });

  router.post("/analyze", requireApiKey, parseJson, async (request, response) => {
    const input = request.body;
    const validation = await validateAnalyzeInput(input);
    if (!validation.ok) return response.status(400).json({ detail: validation.error });
    // Forward only the fields in the public contract.
    const { source, text, url, imageBase64 } = input;
    const result = await deps.runAnalysis({ source, text, url, imageBase64, image: validation.image });
    const hash = createHash("sha256").update(JSON.stringify([text?.trim() ?? "", url?.trim() ?? "", imageBase64 ?? ""])).digest("hex");
    const audit = {
      requestId: result.requestId, source, level: result.level,
      scenarioId: result.scenario?.id ?? null, contentHash: hash,
    };
    const checkLogged = Promise.resolve().then(() => deps.logCheck(audit)).then(() => true, () => false);
    saveRequestMeta(result.requestId, { level: result.level, scenarioName: result.scenario?.name ?? null, hash, checkLogged });
    return response.set("Cache-Control", "no-store").json(result);
  });

  router.post("/alert", requireApiKey, parseJson, async (request, response) => {
    const body = request.body;
    if (!body || typeof body.requestId !== "string" || body.confirmed !== true ||
        Object.keys(body).some(key => key !== "requestId" && key !== "confirmed")) {
      return response.status(400).json({ detail: "Cần mã yêu cầu và xác nhận gửi." });
    }
    const requestId = body.requestId;
    const meta = getRequestMeta(requestId);
    if (!meta) return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });

    const result = await Promise.resolve().then(() => deps.sendAlertSms({
      requestId, level: meta.level, scenarioName: meta.scenarioName, contentHash: meta.hash, manual: true,
    })).catch(() => ({ triggered: false, status: "failed", recipients: 0 }));
    void meta.checkLogged?.then(async ok => {
      if (ok) await deps.logSms({ requestId, maskedPhone: "****", status: result.status });
    }).catch(() => {});
    return response.set("Cache-Control", "no-store").json(result);
  });

  router.get("/alert/:requestId", requireApiKey, async (request, response) => {
    const { requestId } = request.params;
    if (!getRequestMeta(requestId)) {
      return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });
    }
    const result = await Promise.resolve().then(() => deps.getAlertSmsStatus(requestId))
      .catch(() => ({ status: "unknown" }));
    return response.set("Cache-Control", "no-store").json(result);
  });

  return router;
}
