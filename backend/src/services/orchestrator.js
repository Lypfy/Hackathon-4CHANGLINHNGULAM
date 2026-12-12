// @ts-check
import { readImage } from "../utils/imageInput.js";
import { readText } from "./ocrService.js";
import { describeQr, scanQr } from "./qrDecoder.js";
import { assess } from "./scorer.js";

/** @param {Buffer} buffer @param {string} mimeType @returns {Promise<import('../types/scan.js').ScanResult>} */
export async function assessImage(buffer, mimeType) {
  const image = await readImage(buffer, mimeType);

  const qr = scanQr(image);
  if (qr) {
    return {
      risk: "yellow",
      signals: describeQr(qr),
      action: "Hãy xác minh người gửi và thông tin thanh toán qua kênh chính thức.",
    };
  }

  const text = await readText(image);
  if (!text) {
    return {
      risk: "yellow",
      signals: ["Không đọc được chữ hoặc mã QR trong ảnh."],
      action: "Thử ảnh rõ hơn hoặc bôi đen nội dung để quét văn bản.",
    };
  }
  const result = assess(text);
  return {
    risk: result.risk === "red" ? "red" : "yellow",
    signals: [...result.signals, "Kết quả dựa trên chữ đọc từ ảnh. Ảnh biên lai không xác minh giao dịch."],
    action: result.risk === "red" ? result.action : "Kiểm tra lại nội dung ảnh và xác minh qua kênh chính thức.",
  };
}
