import { imageSize } from "image-size";
import { Jimp } from "jimp";

export const imageTypes = ["image/png", "image/jpeg"];
const mimeByType: Partial<Record<string, string>> = { png: "image/png", jpg: "image/jpeg" };
const MAX_PIXELS = 8_000_000;

export class ImageScanError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type ScanImage = Awaited<ReturnType<typeof Jimp.read>>;

export async function readImage(buffer: Buffer, mimeType: string): Promise<ScanImage> {
  let dimensions: ReturnType<typeof imageSize>;
  try {
    dimensions = imageSize(buffer);
  } catch {
    throw new ImageScanError(422, "Ảnh không đọc được hoặc đã bị hỏng.");
  }

  const { width, height, type } = dimensions;
  if (!type || mimeByType[type] !== mimeType) {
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
