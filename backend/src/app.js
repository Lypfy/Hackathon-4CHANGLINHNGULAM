// @ts-check
import express from "express";
import { createScansRouter } from "./routes/analyze.js";

import { createDeepAnalysisRouter } from "./routes/deepAnalysis.js";

/** @param {Parameters<typeof createDeepAnalysisRouter>[0] & Parameters<typeof createScansRouter>[0]} [analysisOptions] */
export function createApp(analysisOptions) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/health", (_request, response) => response.json({ status: "ok" }));
  app.use("/api/v1/scans", createScansRouter(analysisOptions));
  app.use("/api", createDeepAnalysisRouter(analysisOptions));

  app.use((_request, response) => response.status(404).json({ detail: "Không tìm thấy API." }));
  /** @type {import("express").ErrorRequestHandler} */
  const handleError = (error, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error?.type === "entity.parse.failed") {
      return response.status(400).json({ detail: "JSON không hợp lệ." });
    }
    if (error?.type === "entity.too.large") {
      return response.status(413).json({ detail: "Nội dung gửi lên quá lớn." });
    }
    if (typeof error?.status === "number" && error.status >= 400 && error.status < 500) {
      return response.status(error.status).json({ detail: "Không đọc được nội dung gửi lên." });
    }
    return response.status(500).json({ detail: "Lỗi máy chủ." });
  };
  app.use(handleError);

  return app;
}
