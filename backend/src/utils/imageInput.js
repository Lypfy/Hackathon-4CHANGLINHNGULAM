// @ts-check
import { imageSize } from "image-size";
import { Jimp } from "jimp";

export const imageTypes = ["image/png", "image/jpeg"];
const mimeByType = new Map([["png", "image/png"], ["jpg", "image/jpeg"]]);
const MAX_PIXELS = 8_000_000;

export class ImageScanError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @typedef {Awaited<ReturnType<typeof Jimp.read>>} ScanImage */

/** @param {Buffer} buffer @param {string} mimeType @returns {Promise<ScanImage>} */
export async function readImage(buffer, mimeType) {
  let dimensions;
  try {
    dimensions = imageSize(buffer);
  } catch {
    throw new ImageScanError(422, "Ảnh không đọc được hoặc đã bị hỏng.");
  }

  const { width, height, type } = dimensions;
  if (!type || mimeByType.get(type) !== mimeType) {
    throw new ImageScanError(415, "Nội dung ảnh phải đúng định dạng PNG hoặc JPEG.");
  }
  if (!width || !height || width * height > MAX_PIXELS) {
    throw new ImageScanError(413, "Ảnh vượt quá giới hạn 8 triệu pixel.");
  }

  try {
    return await Jimp.read(buffer);
  } catch {
    throw new ImageScanError(422, "Ảnh không đọc được hoặc đã bị hỏng.");
  }
}

/** @param {unknown} data */
export async function readAnalysisImage(data) {
  const match = typeof data === "string" &&
    /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match) throw new ImageScanError(400, "Cần ảnh PNG hoặc JPEG dạng data URI.");
  const [, mimeType, base64] = match;
  if (base64.length > Math.ceil(5 * 1024 * 1024 / 3) * 4) {
    throw new ImageScanError(400, "Ảnh vượt quá 5 MB.");
  }
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length > 5 * 1024 * 1024) throw new ImageScanError(400, "Ảnh vượt quá 5 MB.");
  if (buffer.toString("base64") !== base64) throw new ImageScanError(400, "Base64 không hợp lệ.");
  return readImage(buffer, mimeType);
}
