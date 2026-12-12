// @ts-check
import express, { Router } from "express";

import { MAX_SCAN_LENGTH } from "../config.js";
import { allowLocalScan } from "../middleware/localOrigin.js";
import { assessDeep, assessImage } from "../services/orchestrator.js";
import { assess } from "../services/scorer.js";
import { imageTypes, ImageScanError } from "../utils/imageInput.js";

/** @param {{listTextRules?: typeof import("../services/db.js").listTextRules}} [options] */
export function createScansRouter(options = {}) {
  const router = Router();

  router.post("/", allowLocalScan, express.json({ limit: "32kb" }), async (request, response) => {
    const body = request.body;
    const text = typeof body === "object" && body !== null && "text" in body ? body.text : undefined;
    if (typeof text !== "string" || Array.from(text).length > MAX_SCAN_LENGTH || !text.trim()) {
      return response.status(422).json({ detail: "Nội dung quét cần từ 1 đến 3000 ký tự." });
    }
    const trimmed = text.trim();
    const baseline = await assess(trimmed, options.listTextRules);
    return response.json(body.mode === "deep" ? await assessDeep({ text: trimmed }, baseline) : baseline);
  });

  router.post("/image", allowLocalScan, (request, response, next) => {
    if (!request.is(imageTypes)) {
      return response.status(415).json({ detail: "Chỉ hỗ trợ ảnh PNG hoặc JPEG." });
    }
    return next();
  }, express.raw({ type: imageTypes, limit: "5mb", inflate: false }), async (request, response) => {
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
      return response.status(422).json({ detail: "Chưa có dữ liệu ảnh." });
    }
    try {
      const mimeType = request.is(imageTypes);
      if (typeof mimeType !== "string") {
        return response.status(415).json({ detail: "Chỉ hỗ trợ ảnh PNG hoặc JPEG." });
      }
      return response.json(await assessImage(request.body, mimeType, { deep: request.query.mode === "deep", loadRules: options.listTextRules }));
    } catch (error) {
      if (error instanceof ImageScanError) {
        return response.status(error.status).json({ detail: error.message });
      }
      console.error("Image scan failed:", error instanceof Error ? error.name : "Unknown error");
      return response.status(503).json({ detail: "Chưa đọc được ảnh. Vui lòng thử lại." });
    }
  });

  return router;
}

export default createScansRouter();
