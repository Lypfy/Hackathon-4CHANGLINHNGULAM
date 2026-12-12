import { createRequire } from "node:module";
import { dirname } from "node:path";

import { createWorker, type Worker } from "tesseract.js";

import { ImageScanError, type ScanImage } from "../utils/imageInput.ts";

const require = createRequire(import.meta.url);
let ocrBusy = false;

export async function readText(image: ScanImage): Promise<string> {
  if (ocrBusy) throw new ImageScanError(429, "Đang đọc một ảnh khác. Hãy thử lại sau.");
  ocrBusy = true;
  let worker: Worker | undefined;
  try {
    const language = require.resolve("@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz");
    worker = await createWorker("vie", 1, { langPath: dirname(language), cacheMethod: "none" });
    const result = await worker.recognize(await image.getBuffer("image/png"));
    return result.data.text.trim().normalize("NFC");
  } finally {
    try {
      await worker?.terminate();
    } finally {
      ocrBusy = false;
    }
  }
}
