import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { LOCAL_HOST, PORT } from "./config.js";
import { initOcrWorker } from "./services/ocrService.js";

createApp({
  tokenStorePath: join(tmpdir(), "antiscam-guardian-tokens.json"),
}).listen(PORT, LOCAL_HOST, () => {
  console.log(`Anti-Scam API: http://${LOCAL_HOST}:${PORT}`);
  void initOcrWorker().catch(() => console.warn("Không khởi động sẵn được OCR. Hệ thống sẽ thử lại khi nhận ảnh."));
});
