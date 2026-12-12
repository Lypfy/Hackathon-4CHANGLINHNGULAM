// @ts-check
import { createHash, randomUUID } from "node:crypto";
import express, { Router } from "express";
import { allowExtension, requireApiKey } from "../middleware/auth.js";
import { assess } from "../services/scorer.js";
import { ImageScanError, readImage } from "../utils/imageInput.js";
import { getRequestMeta, saveRequestMeta } from "../utils/requestCache.js";

const router = Router();
const parseJson = express.json({ limit: "10mb" });
const sources = new Set(["sidepanel", "contextmenu", "autowatch"]);

/** @param {unknown} body @returns {Promise<{ ok: boolean, error?: string }>} */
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
    const url = typeof input.url === "string" ? URL.parse(input.url) : null;
    if (!url || !["http:", "https:"].includes(url.protocol)) {
      return { ok: false, error: "Địa chỉ phải dùng HTTP hoặc HTTPS." };
    }
  }
  if (input.imageBase64 !== undefined) {
    const match = typeof input.imageBase64 === "string" &&
      /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.imageBase64);
    if (!match) return { ok: false, error: "Cần ảnh PNG hoặc JPEG dạng data URI." };
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.toString("base64") !== match[2]) return { ok: false, error: "Base64 không hợp lệ." };
    try {
      await readImage(buffer, match[1]);
    } catch (error) {
      if (error instanceof ImageScanError) return { ok: false, error: error.message };
      throw error;
    }
  }
  if (!input.text?.trim() && !input.url && !input.imageBase64) {
    return { ok: false, error: "Cần văn bản, URL hoặc ảnh để phân tích." };
  }
  return { ok: true };
}

/** @param {import("../types/analysis.js").AnalyzeInput} input @returns {import("../types/analysis.js").AnalysisResult} */
function mockAnalysis(input) {
  const scan = assess(input.text ?? "");
  const hasUncheckedMedia = Boolean(input.url || input.imageBase64);
  const level = scan.risk === "red" ? "RED" : scan.risk === "yellow" || hasUncheckedMedia ? "YELLOW" : "GREEN";
  const headline = {
    RED: "Nguy hiểm – đừng làm theo",
    YELLOW: "Đáng ngờ hoặc chưa đủ thông tin – hãy xác minh",
    GREEN: "Chưa thấy dấu hiệu lừa đảo",
  }[level];
  return {
    requestId: randomUUID(),
    mode: "mock",
    level, headline,
    reasons: scan.signals.map(message => ({ code: "TEXT_RULE", severity: "warning", message })),
    advice: [scan.action, "Kết quả không đảm bảo 100%"],
    speechText: `${headline}. ${scan.action}`,
    scenario: null,
    coverage: { ai: "skipped", url: "skipped", qr: "skipped", ocr: "skipped", rag: "skipped", blacklist: "skipped" },
    citations: [],
    qr: null,
  };
}

router.all(["/health", "/analyze", "/alert"], allowExtension);
router.get("/health", (_request, response) => {
  response.json({ ok: true, device: "offline", ai: "disabled", db: "disabled" });
});

router.post("/analyze", requireApiKey, parseJson, async (request, response) => {
  const input = request.body;
  const validation = await validateAnalyzeInput(input);
  if (!validation.ok) return response.status(400).json({ detail: validation.error });
  const result = mockAnalysis(input);
  const hash = createHash("sha256")
    .update(JSON.stringify([input.text?.trim(), input.url, input.imageBase64]))
    .digest("hex");
  saveRequestMeta(result.requestId, { level: result.level, scenarioName: null, hash });
  return response.set("Cache-Control", "no-store").json(result);
});

router.post("/alert", requireApiKey, parseJson, (request, response) => {
  const body = request.body;
  if (!body || typeof body.requestId !== "string" || body.confirmed !== true ||
      Object.keys(body).some(key => key !== "requestId" && key !== "confirmed")) {
    return response.status(400).json({ detail: "Cần mã yêu cầu và xác nhận gửi." });
  }
  if (!getRequestMeta(body.requestId)) {
    return response.status(404).json({ detail: "Mã yêu cầu đã hết hạn hoặc không tồn tại." });
  }
  return response.json({ triggered: false, status: "no_device", recipients: 0 });
});

export default router;
