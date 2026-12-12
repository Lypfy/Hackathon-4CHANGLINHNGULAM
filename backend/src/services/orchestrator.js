// @ts-check
import { readImage } from "../utils/imageInput.js";
import { readText } from "./ocrService.js";
import { describeQr, scanQr } from "./qrDecoder.js";
import { assess } from "./scorer.js";
import { retrieve } from "./ragService.js";
import { analyzeWithAi } from "./aiService.js";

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
export async function assessImage(buffer, mimeType, { deep = false } = {}) {
  const image = await readImage(buffer, mimeType);
  const imageBase64 = deep ? buffer.toString("base64") : undefined;

  const qr = scanQr(image);
  if (qr) {
    /** @type {ScanResult} */
    const baseline = {
      risk: "yellow",
      signals: describeQr(qr),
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
  const result = assess(text);
  /** @type {ScanResult} */
  const baseline = {
    risk: result.risk === "red" ? "red" : "yellow",
    signals: [...result.signals, "Kết quả dựa trên chữ đọc từ ảnh. Ảnh biên lai không xác minh giao dịch."],
    action: result.risk === "red" ? result.action : "Kiểm tra lại nội dung ảnh và xác minh qua kênh chính thức.",
  };
  return deep ? assessDeep({ imageBase64, ocrText: text }, baseline) : baseline;
}
