import express, { type NextFunction, type Request, type Response } from "express";
import scans from "./routes/analyze.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  app.get("/health", (_request, response) => response.json({ status: "ok" }));
  app.use("/api/v1/scans", scans);

  app.use((_request, response) => response.status(404).json({ detail: "Không tìm thấy API." }));
  app.use((error: { type?: string; status?: number } | undefined, _request: Request, response: Response, next: NextFunction) => {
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
    console.error(error);
    return response.status(500).json({ detail: "Lỗi máy chủ." });
  });

  return app;
}
