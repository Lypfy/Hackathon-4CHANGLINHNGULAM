import express, { Router } from "express";

import { MAX_SCAN_LENGTH } from "../config.js";
import { assess } from "../services/detection/rules.js";

const router = Router();

function allowLocalScan(request, response, next) {
  // Only accept local same-origin traffic or a Chrome extension when Origin is present.
  const origin = request.get("origin");
  const localOrigin = `${request.protocol}://${request.get("host")}`;
  if (origin && origin !== localOrigin && !origin.startsWith("chrome-extension://")) {
    return response.status(403).json({ detail: "Origin không được phép." });
  }
  return next();
}

router.post("/", allowLocalScan, express.json({ limit: "32kb" }), (request, response) => {
  const { text } = request.body ?? {};
  if (typeof text !== "string" || Array.from(text).length > MAX_SCAN_LENGTH || !text.trim()) {
    return response.status(422).json({ detail: "Nội dung quét cần từ 1 đến 3000 ký tự." });
  }
  return response.json(assess(text.trim()));
});

export default router;
