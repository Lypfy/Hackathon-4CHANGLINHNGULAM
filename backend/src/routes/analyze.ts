import express, { Router } from "express";

import { MAX_SCAN_LENGTH } from "../config.ts";
import { allowLocalScan } from "../middleware/localOrigin.ts";
import { assessImage } from "../services/orchestrator.ts";
import { assess } from "../services/scorer.ts";
import { imageTypes, ImageScanError } from "../utils/imageInput.ts";

const router = Router();

router.post("/", allowLocalScan, express.json({ limit: "32kb" }), (request, response) => {
  const body: unknown = request.body;
  const text = typeof body === "object" && body !== null && "text" in body ? body.text : undefined;
  if (typeof text !== "string" || Array.from(text).length > MAX_SCAN_LENGTH || !text.trim()) {
    return response.status(422).json({ detail: "Nội dung quét cần từ 1 đến 3000 ký tự." });
  }
  return response.json(assess(text.trim()));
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
    return response.json(await assessImage(request.body, mimeType));
  } catch (error) {
    if (error instanceof ImageScanError) {
      return response.status(error.status).json({ detail: error.message });
    }
    console.error("Image scan failed:", error instanceof Error ? error.name : "Unknown error");
    return response.status(503).json({ detail: "Chưa đọc được ảnh. Vui lòng thử lại." });
  }
});

export default router;
