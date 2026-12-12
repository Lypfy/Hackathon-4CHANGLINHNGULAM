import { createRequire } from "node:module";
import type { ScanImage } from "../utils/imageInput.ts";

const jsQR: typeof import("jsqr").default = createRequire(import.meta.url)("jsqr");

function fields(text: string) {
  const input = Array.from(text);
  const result = new Map<string, string>();
  for (let i = 0; i < input.length;) {
    const header = input.slice(i, i + 4).join("");
    if (!/^\d{4}$/.test(header)) return null;
    const id = header.slice(0, 2);
    const length = Number(header.slice(2));
    i += 4;
    if (length === 0 || i + length > input.length || result.has(id)) return null;
    result.set(id, input.slice(i, i + length).join(""));
    i += length;
  }
  return result;
}

function validChecksum(payload: string) {
  if (!/6304[0-9a-f]{4}$/i.test(payload)) return false;
  let crc = 0xffff;
  for (const byte of Buffer.from(payload.slice(0, -4), "utf8")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc === Number.parseInt(payload.slice(-4), 16);
}

export function describeQr(payload: string): string[] {
  if (/^https?:\/\//i.test(payload)) return ["Mã QR chứa đường link. Hãy kiểm tra địa chỉ trước khi mở."];
  const tags = fields(payload);
  const payment = fields(tags?.get("38") ?? "");
  if (payment?.get("00") !== "A000000727") {
    return ["Ảnh có mã QR. Hệ thống chưa xác minh được mục đích của mã."];
  }
  if (!validChecksum(payload)) return ["Mã có dấu hiệu VietQR nhưng mã kiểm tra CRC không hợp lệ."];
  const beneficiary = fields(payment.get("01") ?? "");
  const bank = beneficiary?.get("00");
  const account = beneficiary?.get("01");
  const amount = tags?.get("54");
  const signals = ["Nhận diện mã VietQR. Mã QR không xác nhận danh tính người nhận hoặc giao dịch."];
  if (bank && account && /^\d{6}$/.test(bank) && /^\d{5,19}$/.test(account)) {
    signals.push(`Mã ngân hàng ${bank}, tài khoản kết thúc bằng ${account.slice(-4)}.`);
  }
  if (tags?.get("53") === "704" && amount && /^\d{1,13}(?:\.\d{1,2})?$/.test(amount)) {
    signals.push(`Số tiền ghi trong mã: ${new Intl.NumberFormat("vi-VN").format(Number(amount))} VND.`);
  }
  return signals;
}

export function scanQr(image: ScanImage): string | undefined {
  const { data, width, height } = image.bitmap;
  const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  return jsQR(pixels, width, height)?.data;
}
