// @ts-check
import { randomUUID } from "node:crypto";
import { readAnalysisImage, readImage } from "../utils/imageInput.js";
import { extractPaymentReferences, extractPhonesAndAccounts, extractUrls } from "../utils/textExtract.js";
import { readText } from "./ocrService.js";
import { checkQrMismatch, decodeVietQr, describeQr, scanQr } from "./qrDecoder.js";
import { assess, score } from "./scorer.js";
import { retrieve } from "./ragService.js";
import { analyzeWithAi } from "./aiService.js";
import { analyzeUrl } from "./urlAnalyzer.js";
import { checkBlacklist, listScenarios, listTextRules } from "./db.js";

/** @typedef {import('../types/scan.js').ScanResult} ScanResult */
/** @typedef {NonNullable<Parameters<typeof analyzeWithAi>[0]> & { qr?: { payload: string } }} DeepInput */

/** @param {DeepInput} input @param {ScanResult} baseline */
export async function assessDeep(input, baseline, services = { retrieve, analyzeWithAi }) {
  const coverage = { rag: "skipped", ai: "skipped" };
  const query = [input.text, input.ocrText, input.qr?.payload].filter(Boolean).join("\n").slice(0, 8000);
  /** @type {Awaited<ReturnType<typeof retrieve>>} */
  let docs = [];
  if (query.trim()) {
    try {
      docs = await services.retrieve(query, 3);
      coverage.rag = "ok";
    } catch {
      coverage.rag = "error";
    }
  }
  try {
    const aiReport = await services.analyzeWithAi({ ...input, docs });
    coverage.ai = "ok";
    const ranking = ["green", "yellow", "red"];
    const aiRisk = /** @type {ScanResult['risk']} */ (aiReport.level.toLowerCase());
    return {
      ...baseline,
      risk: ranking.indexOf(aiRisk) > ranking.indexOf(baseline.risk) ? aiRisk : baseline.risk,
      signals: [...new Set([...baseline.signals, ...aiReport.redFlags])],
      action: aiReport.isReceipt ? aiReport.advice[0] : baseline.action,
      aiReport,
      coverage,
    };
  } catch {
    coverage.ai = "error";
    return { ...baseline, aiReport: null, coverage };
  }
}

/** @param {Buffer} buffer @param {string} mimeType @returns {Promise<import('../types/scan.js').ScanResult>} */
export async function assessImage(buffer, mimeType, { deep = false, loadRules = listTextRules } = {}) {
  const image = await readImage(buffer, mimeType);
  const imageBase64 = deep ? buffer.toString("base64") : undefined;

  const qr = scanQr(image);
  if (qr) {
    /** @type {ScanResult} */
    const baseline = {
      risk: "yellow",
      signals: await describeQr(qr),
      action: "Hãy xác minh người gửi và thông tin thanh toán qua kênh chính thức.",
    };
    return deep ? assessDeep({ imageBase64, qr: { payload: qr } }, baseline) : baseline;
  }

  const text = await readText(image);
  if (!text) {
    /** @type {ScanResult} */
    const baseline = {
      risk: "yellow",
      signals: ["Không đọc được chữ hoặc mã QR trong ảnh."],
      action: "Thử ảnh rõ hơn hoặc bôi đen nội dung để quét văn bản.",
    };
    return deep ? assessDeep({ imageBase64 }, baseline) : baseline;
  }
  const result = await assess(text, loadRules);
  /** @type {ScanResult} */
  const baseline = {
    risk: result.risk === "red" ? "red" : "yellow",
    signals: [...result.signals, "Kết quả dựa trên chữ đọc từ ảnh. Ảnh biên lai không xác minh giao dịch."],
    action: result.risk === "red" ? result.action : "Kiểm tra lại nội dung ảnh và xác minh qua kênh chính thức.",
  };
  return deep ? assessDeep({ imageBase64, ocrText: text }, baseline) : baseline;
}

const analysisServices = { analyzeUrl, readText, decodeVietQr, retrieve, analyzeWithAi, checkBlacklist, listScenarios, listTextRules };
/** @typedef {import('../types/analysis.js').Coverage} Coverage */
/** @typedef {import('../types/analysis.js').Reason} Reason */
/** @typedef {import('../types/analysis.js').BlacklistHit} BlacklistHit */

/**
 * @template T
 * @param {()=>Promise<T>} work
 * @param {number} limit
 * @returns {Promise<T>}
 */
export async function deadline(work, limit) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  try {
    /** @type {Promise<never>} */
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Analysis deadline exceeded")), limit);
    });
    return await Promise.race([Promise.resolve().then(work), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** @param {string | undefined} value */
function httpUrl(value) {
  const url = value ? URL.parse(value.trim()) : null;
  if (!url || !["http:", "https:"].includes(url.protocol)) return null;
  url.hash = "";
  return url;
}

/**
 * @param {import('../types/analysis.js').AnalyzeInput & {image?: import('../utils/imageInput.js').ScanImage}} input
 * @param {Partial<typeof analysisServices>} [deps]
 * @returns {Promise<import('../types/analysis.js').AnalysisResult>}
 */
export async function runAnalysis(input, deps = {}) {
  const services = { ...analysisServices, ...deps };
  const { source, imageBase64 } = input;
  const suppliedUrl = httpUrl(input.url)?.href;
  const text = [input.text?.trim(), suppliedUrl].filter(Boolean).join("\n");
  const image = input.image ?? (imageBase64 ? await readAnalysisImage(imageBase64) : undefined);
  /** @type {Coverage} */
  const coverage = { ai: "skipped", url: "skipped", qr: "skipped", ocr: "skipped", rag: "skipped", blacklist: "skipped" };
  /** @type {Set<string>} */
  const checkedUrls = new Set();
  /** @type {Awaited<ReturnType<typeof analyzeUrl>>[]} */
  const urlReports = [];

  /**
   * @template T
   * @param {keyof Coverage} stage
   * @param {()=>Promise<T>} work
   * @param {number} limit
   */
  async function observe(stage, work, limit) {
    try {
      const value = await deadline(work, limit);
      if (coverage[stage] !== "error") coverage[stage] = "ok";
      return value;
    } catch {
      coverage[stage] = "error";
      return undefined;
    }
  }

  /** @param {(string | undefined)[]} candidates */
  async function checkUrls(candidates) {
    const reports = await Promise.all(candidates.flatMap(candidate => {
      const url = httpUrl(candidate);
      if (!url || checkedUrls.has(url.href) || checkedUrls.size >= 3) return [];
      checkedUrls.add(url.href);
      return [observe("url", async () => ({
        ...await services.analyzeUrl(url.href, { blacklistDomains: [] }),
        url: url.href,
      }), 3500)];
    }));
    for (const report of reports) if (report) urlReports.push(report);
  }

  const [, ocrResult, qrReport, scenarios] = await Promise.all([
    checkUrls([suppliedUrl, ...extractUrls(input.text ?? "")]),
    image && observe("ocr", () => services.readText(image), 8000),
    image && observe("qr", () => services.decodeVietQr(image), 4000),
    deadline(() => services.listScenarios(), 2500).catch(() => []),
  ]);
  const ocrText = ocrResult?.trim() ?? "";
  const query = [text, ocrText, qrReport?.qrUrl].filter(Boolean).join("\n").slice(0, 8000);
  /** @type {{id: string | number, title: string, source: string, url: string}[]} */
  const docs = query ? await observe("rag", () => services.retrieve(query, 3), 6000) ?? [] : [];
  const aiReport = await observe("ai", () => services.analyzeWithAi({
    text,
    imageBase64,
    ocrText,
    qr: qrReport?.found ? {
      url: qrReport.qrUrl, bank: qrReport.bank, account: qrReport.account, amount: qrReport.amount,
    } : null,
    docs, scenarios,
  }), 15500);

  await checkUrls([qrReport?.qrUrl ?? undefined, ...extractUrls(ocrText), ...(aiReport?.extracted?.urls ?? [])]);
  const fields = extractPhonesAndAccounts([text, ocrText, ...(aiReport?.extracted?.phones ?? [])].join("\n"));
  const paymentReferences = extractPaymentReferences([text, ocrText].join("\n"));
  const accounts = [...fields.accounts, ...(aiReport?.extracted?.bankAccounts ?? []).map(item => item.account)];
  const domains = [...new Set([
    ...urlReports.flatMap(report => report.domain ? [report.domain] : []),
    ...[...checkedUrls].map(url => new URL(url).hostname.replace(/\.$/, "")),
  ])];
  /** @type {BlacklistHit[]} */
  let blacklistHits = [];
  if (domains.length || fields.phones.length || accounts.length || qrReport?.account) {
    const hits = await observe("blacklist", () => services.checkBlacklist({
      domains,
      phones: fields.phones,
      accounts: qrReport?.account ? [...accounts, qrReport.account] : accounts,
    }), 2500) ?? [];
    blacklistHits = hits.flatMap(({type, value}) => (
      type === "domain" || type === "phone" || type === "account" ? [{type, value}] : []
    ));
  }

  /** @type {Reason[]} */
  const localReasons = [];
  const local = await assess([input.text, ocrText].filter(Boolean).join("\n"), services.listTextRules);
  local.signals.forEach((message, index) => localReasons.push({
    code: `TEXT_RULE_${index + 1}`,
    severity: local.risk === "red" ? "critical" : "warning",
    message,
  }));
  if (aiReport?.level === "RED" || aiReport?.level === "YELLOW") {
    (aiReport.redFlags ?? []).filter(Boolean).forEach((message, index) => localReasons.push({
      code: `AI_FLAG_${index + 1}`,
      severity: "info",
      message,
    }));
  }
  if (image && !ocrText && !qrReport?.found) {
    localReasons.push({ code: "IMAGE_UNREADABLE", severity: "warning", message: "Chưa đọc được chữ hoặc mã QR trong ảnh." });
  }
  /** @type {Reason[]} */
  const qrReasons = qrReport?.found ? [
    ...(/** @type {Reason[]} */ (qrReport.reasons)).map(({code, severity, message}) => ({code, severity, message})),
    ...(/** @type {Reason[]} */ (checkQrMismatch(qrReport, {
      accounts: paymentReferences.accounts.length ? paymentReferences.accounts : accounts,
      accountLast4: paymentReferences.accountLast4,
      banks: (aiReport?.extracted?.bankAccounts ?? []).map(item => item.bank),
      amounts: paymentReferences.amounts.length ? paymentReferences.amounts : aiReport?.extracted?.amounts ?? [],
    }))).map(({code, severity, message}) => ({
      code, severity, message: code === "QR_MISMATCH" ? "Thông tin trong nội dung kiểm tra không khớp với mã VietQR." : message,
    })),
  ] : [];
  const scored = score({
    source, coverage, aiReport, scenarios, blacklistHits,
    urlReports: [...urlReports, { reasons: localReasons }],
    qrReport: { reasons: qrReasons },
  });
  const usedIds = new Set(aiReport?.usedDocIds ?? []);
  const citations = docs.filter(doc => usedIds.has(Number(String(doc.id).replace(/^KB/i, ""))) && httpUrl(doc.url))
    .map(({ title, source, url }) => ({ title, source, url }));
  return {
    ...scored,
    requestId: randomUUID(),
    mode: "live",
    source,
    coverage,
    citations,
    qr: qrReport?.found ? {
      found: true,
      type: qrReport.qrUrl ? "url" : qrReport.bin || qrReport.account ? "bank" : qrReport.wifi ? "wifi" : "text",
      valid: Boolean(qrReport.valid),
      bank: qrReport.bank ?? null,
      bin: qrReport.bin ?? null,
      account: qrReport.account ? `****${qrReport.account.length > 4 ? qrReport.account.slice(-4) : ""}` : null,
      accountFull: qrReport.account ?? null,
      recipientName: qrReport.recipientName ?? null,
      amount: qrReport.amount ?? null,
      message: qrReport.message ?? null,
      url: qrReport.qrUrl ?? null,
      wifi: qrReport.wifi ?? null,
      urlAnalysis: qrReport.qrUrl ? (() => {
        const report = urlReports.find(report => httpUrl(report.url)?.href === httpUrl(qrReport.qrUrl)?.href);
        const reasons = report?.reasons ?? [];
        return {
          status: report ? "ok" : "unavailable",
          level: !report ? "YELLOW" : reasons.some(reason => reason.severity === "critical") ? "RED"
            : reasons.some(reason => reason.severity === "warning") ? "YELLOW" : "GREEN",
          domain: report?.domain ?? null,
          ageDays: report?.ageDays ?? null,
          reasons,
        };
      })() : null,
    } : null,
  };
}
