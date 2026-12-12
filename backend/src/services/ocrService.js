import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Jimp } from "jimp";
import { createWorker } from "tesseract.js";

import { ImageScanError } from "../utils/imageInput.js";
import { extractPhonesAndAccounts, extractUrls } from "../utils/textExtract.js";

const require = createRequire(import.meta.url);
const OCR_TIMEOUT_MS = 8_000;
const OCR_IDLE_MS = 1_000;
const LOCAL_TESSDATA = fileURLToPath(new URL("../../tessdata", import.meta.url));

let ocrBusy = false;
let sharedWorkerPromise = null;
let idleTimer = null;

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleTerminate() {
  clearIdleTimer();
  idleTimer = setTimeout(() => {
    idleTimer = null;
    terminateOcrWorker();
  }, OCR_IDLE_MS);
  idleTimer.unref?.();
}

function resolveOcrConfig() {
  if (existsSync(join(LOCAL_TESSDATA, "vie.traineddata")) && existsSync(join(LOCAL_TESSDATA, "eng.traineddata"))) {
    return { langs: "vie+eng", langPath: LOCAL_TESSDATA, gzip: false };
  }
  if (existsSync(join(LOCAL_TESSDATA, "vie.traineddata.gz")) && existsSync(join(LOCAL_TESSDATA, "eng.traineddata.gz"))) {
    return { langs: "vie+eng", langPath: LOCAL_TESSDATA, gzip: true };
  }

  const vieFile = require.resolve("@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz");
  const langPath = dirname(vieFile);
  const hasEng = existsSync(join(langPath, "eng.traineddata.gz")) || existsSync(join(langPath, "eng.traineddata"));
  return { langs: hasEng ? "vie+eng" : "vie", langPath, gzip: true };
}

export async function initOcrWorker(ctx = {}) {
  if (ctx.worker) return ctx.worker;
  if (!sharedWorkerPromise) {
    const factory = ctx.workerFactory ?? createWorker;
    const { langs, langPath, gzip } = resolveOcrConfig();
    sharedWorkerPromise = Promise.resolve(
      factory(langs, 1, { langPath, cacheMethod: "none", gzip }),
    ).catch(error => {
      sharedWorkerPromise = null;
      throw error;
    });
  }
  return sharedWorkerPromise;
}

export async function terminateOcrWorker() {
  clearIdleTimer();
  const pending = sharedWorkerPromise;
  sharedWorkerPromise = null;
  if (!pending) return;
  try {
    const worker = await pending;
    await worker?.terminate?.();
  } catch {
    // Ignore errors when disposing a stuck or failed worker.
  }
}

async function toImageBuffer(imageInput) {
  if (Buffer.isBuffer(imageInput)) return imageInput;
  if (imageInput instanceof Uint8Array) return Buffer.from(imageInput);
  if (imageInput?.getBuffer) return imageInput.getBuffer("image/png");
  throw new ImageScanError(422, "Ảnh không đọc được hoặc đã bị hỏng.");
}

async function recognizeWithTimeout(worker, buffer, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ImageScanError(504, "Quá thời gian đọc chữ từ ảnh."));
    }, timeoutMs);
  });
  try {
    return await Promise.race([worker.recognize(buffer), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** @param {import('../utils/imageInput.js').ScanImage | Buffer | Uint8Array} image */
export async function readText(image, ctx = {}) {
  if (ocrBusy) throw new ImageScanError(429, "Đang đọc một ảnh khác. Hãy thử lại sau.");
  ocrBusy = true;
  const timeoutMs = ctx.timeoutMs ?? OCR_TIMEOUT_MS;
  let worker = null;

  try {
    clearIdleTimer();
    const buffer = await toImageBuffer(image);
    worker = await initOcrWorker(ctx);
    const result = await recognizeWithTimeout(worker, buffer, timeoutMs);
    if (!ctx.worker && !ctx.workerFactory) {
      scheduleIdleTerminate();
    }
    return (result?.data?.text ?? "").trim().normalize("NFC");
  } catch (error) {
    if (!ctx.worker) {
      // Reset the shared worker when a recognition fails or times out so future calls recover cleanly.
      sharedWorkerPromise = null;
      Promise.resolve(worker?.terminate?.()).catch(() => {});
    }
    throw error;
  } finally {
    ocrBusy = false;
  }
}

export async function ocrImage(imageInput, ctx = {}) {
  let prepared = imageInput;
  if (Buffer.isBuffer(imageInput) || imageInput instanceof Uint8Array) {
    try {
      await Jimp.read(Buffer.from(imageInput));
    } catch {
      throw new ImageScanError(422, "Ảnh không đọc được hoặc đã bị hỏng.");
    }
    prepared = Buffer.from(imageInput);
  }

  const text = await readText(prepared, ctx);
  const urls = extractUrls(text);
  const { accounts, phones } = extractPhonesAndAccounts(text);
  return { text, urls, accounts, phones };
}
