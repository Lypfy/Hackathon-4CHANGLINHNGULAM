// @ts-check
import { createRequire } from "node:module";
import { dirname } from "node:path";

import { createWorker } from "tesseract.js";

import { ImageScanError } from "../utils/imageInput.js";

const require = createRequire(import.meta.url);
let ocrBusy = false;

/** @param {import("../utils/imageInput.js").ScanImage} image */
export async function readText(image) {
  if (ocrBusy) throw new ImageScanError(429, "Đang đọc một ảnh khác. Hãy thử lại sau.");
  ocrBusy = true;
  /** @type {import("tesseract.js").Worker | undefined} */
  let worker;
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
