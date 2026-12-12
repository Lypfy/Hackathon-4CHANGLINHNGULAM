import { findBank } from "./db.js";
import { createRequire } from "node:module";
import { Jimp } from "jimp";

/** @type {typeof import("jsqr").default} */
const jsQR = createRequire(import.meta.url)("jsqr");
/** @param {string} text */
function fields(text) {
  const input = Array.from(text);
  const result = new Map();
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

/** @param {string} payload */
function validChecksum(payload) {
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

function maskAccount(account) {
  if (!account) return "****";
  return account.length <= 4 ? "****" : `****${account.slice(-4)}`;
}

function normalizeBank(value) {
  if (typeof value !== "string") return "";
  const cleaned = value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.replace(/\s+/g, "");
}

function normalizeAccount(value) {
  return typeof value === "string" ? value.replace(/[\s-]/g, "").trim() : "";
}

function parseAmountValue(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+(?:[.,]\d+)?$/.test(value.trim())) {
    const parsed = Number(value.trim().replace(",", "."));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(amount)} VND`;
}

export function parseEmvCo(payload, banks = {}) {
  const empty = {
    isVietQr: false,
    validCrc: false,
    bin: null,
    bank: null,
    account: null,
    amount: null,
    message: null,
  };
  if (typeof payload !== "string" || !payload) return empty;

  const tags = fields(payload);
  const payment = fields(tags?.get("38") ?? "");
  if (payment?.get("00")?.toUpperCase() !== "A000000727") return empty;

  const validCrc = validChecksum(payload);
  const beneficiary = fields(payment.get("01") ?? "");
  const rawBin = beneficiary?.get("00") ?? null;
  const bin = rawBin && /^\d{6}$/.test(rawBin) ? rawBin : null;
  const bank = bin ? (banks?.[bin] ?? null) : null;

  const rawAccount = beneficiary?.get("01") ?? null;
  const account = rawAccount && /^[a-zA-Z0-9]{4,25}$/.test(rawAccount) ? rawAccount : null;

  const currency = tags?.get("53");
  const rawAmount = tags?.get("54");
  const amount = (!currency || currency === "704") && rawAmount && /^\d{1,13}(?:\.\d{1,2})?$/.test(rawAmount)
    ? Number(rawAmount)
    : null;

  const extra = fields(tags?.get("62") ?? "");
  const message = extra?.get("08")?.trim() || null;

  return { isVietQr: true, validCrc, bin, bank, account, amount, message };
}

async function readBankForQr(payload, ctx) {
  const parsed = parseEmvCo(payload, ctx.banks);
  if (!parsed.validCrc || !parsed.bin || ctx.banks) return { parsed, aliases: ctx.aliases ?? [] };
  try {
    const bank = await findBank(parsed.bin);
    parsed.bank = bank?.name ?? null;
    return { parsed, aliases: bank?.aliases ?? [] };
  } catch {
    return { parsed, aliases: [], lookupFailed: true };
  }
}

export async function describeQr(payload, ctx = {}) {
  if (/^https?:\/\//i.test(payload)) return ["Mã QR chứa đường link. Hãy kiểm tra địa chỉ trước khi mở."];
  const { parsed } = await readBankForQr(payload, ctx);
  if (!parsed.isVietQr) {
    return ["Ảnh có mã QR. Hệ thống chưa xác minh được mục đích của mã."];
  }
  if (!parsed.validCrc) return ["Mã có dấu hiệu VietQR nhưng mã kiểm tra CRC không hợp lệ."];

  const signals = ["Nhận diện mã VietQR. Mã QR không xác nhận danh tính người nhận hoặc giao dịch."];
  if (parsed.bin && parsed.account) {
    const bankLabel = parsed.bank ? `${parsed.bank} (${parsed.bin})` : `Mã ngân hàng ${parsed.bin}`;
    signals.push(`${bankLabel}, tài khoản kết thúc bằng ${parsed.account.slice(-4)}.`);
  }
  if (parsed.amount !== null) {
    signals.push(`Số tiền ghi trong mã: ${formatVnd(parsed.amount)}.`);
  }
  return signals;
}

/** @param {import("../utils/imageInput.js").ScanImage} image */
export function scanQr(image) {
  const read = bitmap => {
    const { data, width, height } = bitmap;
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
    return jsQR(pixels, width, height, { inversionAttempts: "attemptBoth" })?.data;
  };
  const direct = read(image.bitmap);
  if (direct) return direct;
  // A bounded second pass can improve thresholding for resized or colored codes.
  const adjusted = new Jimp({
    width: image.bitmap.width, height: image.bitmap.height,
    data: Buffer.from(image.bitmap.data),
  });
  const scale = Math.min(1200 / Math.max(image.bitmap.width, image.bitmap.height),
    Math.max(1, 600 / Math.min(image.bitmap.width, image.bitmap.height)));
  adjusted.resize({ w: Math.max(1, Math.round(image.bitmap.width * scale)),
    h: Math.max(1, Math.round(image.bitmap.height * scale)) }).greyscale().contrast(0.3);
  return read(adjusted.bitmap);
}

export async function decodeVietQr(imageInput, ctx = {}) {
  const empty = {
    found: false,
    payload: null,
    qrUrl: null,
    valid: false,
    bank: null,
    bin: null,
    account: null,
    amount: null,
    message: null,
    reasons: [],
  };

  let image = null;
  if (imageInput?.bitmap) {
    image = imageInput;
  } else if (Buffer.isBuffer(imageInput) || imageInput instanceof Uint8Array) {
    try {
      image = await Jimp.read(Buffer.from(imageInput));
    } catch {
      return empty;
    }
  } else {
    return empty;
  }

  const scanner = ctx.scanner ?? scanQr;
  const payload = scanner(image);
  if (!payload) return empty;

  const trimmed = payload.trim();
  if (trimmed.startsWith("WIFI:")) {
    const values = new Map();
    for (const field of trimmed.slice(5).matchAll(/([A-Z]+):((?:\\.|[^;\\])*);/g)) {
      values.set(field[1], field[2].replace(/\\(.)/g, "$1"));
    }
    return {
      ...empty, found: true, payload,
      wifi: { ssid: values.get("S") ?? "", password: values.get("P") ?? "", authentication: values.get("T") ?? "" },
      reasons: [{ code: "QR_WIFI", severity: "info", message: "Mã QR chứa cấu hình kết nối Wi-Fi." }],
    };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      ...empty,
      found: true,
      payload,
      qrUrl: trimmed,
      reasons: [{
        code: "QR_URL",
        severity: "warning",
        message: "Mã QR chứa đường link. Hãy kiểm tra địa chỉ trước khi mở.",
        evidence: trimmed,
      }],
    };
  }

  const { parsed, aliases, lookupFailed } = await readBankForQr(payload, ctx);
  if (!parsed.isVietQr) {
    return {
      ...empty,
      found: true,
      payload,
      reasons: [{
        code: "QR_PLAIN_TEXT",
        severity: "info",
        message: "Ảnh có mã QR nhưng không phải mã VietQR. Hệ thống chưa xác minh được mục đích của mã.",
        evidence: trimmed.slice(0, 80),
      }],
    };
  }

  const baseResult = {
    found: true,
    payload,
    qrUrl: null,
    valid: parsed.validCrc,
    bank: parsed.bank,
    aliases,
    bin: parsed.bin,
    account: parsed.account,
    recipientName: fields(payload)?.get("59")?.trim() || null,
    amount: parsed.amount,
    message: parsed.message,
  };

  if (!parsed.validCrc) {
    return {
      ...baseResult,
      valid: false,
      reasons: [{
        code: "QR_CRC_INVALID",
        severity: "warning",
        message: "Mã có dấu hiệu VietQR nhưng mã kiểm tra CRC không hợp lệ.",
        evidence: payload.slice(-8),
      }],
    };
  }

  const masked = maskAccount(parsed.account);
  const bankDisplay = parsed.bank ?? (parsed.bin ? `BIN ${parsed.bin}` : "Ngân hàng không rõ");
  const amountText = parsed.amount !== null ? `, số tiền ${formatVnd(parsed.amount)}` : "";
  const reasons = [{
    code: "QR_INFO",
    severity: "info",
    message: `VietQR tới ${bankDisplay}, tài khoản ${masked}${amountText}.`,
    evidence: `${bankDisplay} ${masked}`,
  }];

  if (lookupFailed) reasons.push({
    code: "BANK_DIRECTORY_UNAVAILABLE", severity: "warning",
    message: "Chưa tra được tên ngân hàng theo BIN.", evidence: parsed.bin,
  });
  const blacklist = new Set(
    Array.from(ctx.blacklistAccounts ?? [], normalizeAccount).filter(Boolean),
  );
  if (parsed.account && blacklist.has(normalizeAccount(parsed.account))) {
    reasons.push({
      code: "QR_ACCOUNT_BLACKLIST",
      severity: "critical",
      message: `Tài khoản ${masked} trong mã VietQR nằm trong danh sách cảnh báo lừa đảo.`,
      evidence: masked,
    });
  }

  return { ...baseResult, reasons };
}

export function checkQrMismatch(qrReport, extracted) {
  if (!qrReport?.found || !qrReport?.valid || !extracted) return [];
  const reasons = [];
  const ambiguous = () => {
    if (!reasons.some(reason => reason.code === "QR_REFERENCE_AMBIGUOUS")) reasons.push({
      code: "QR_REFERENCE_AMBIGUOUS",
      severity: "warning",
      message: "Nội dung có nhiều thông tin thanh toán khác nhau. Hãy xác minh đúng người nhận và số tiền cần chuyển.",
    });
  };

  const mentionedBanks = [
    ...(Array.isArray(extracted.banks) ? extracted.banks : []),
    ...(extracted.bank ? [extracted.bank] : []),
  ].map(item => String(item).trim()).filter(Boolean);

  if (mentionedBanks.length > 0 && (qrReport.bank || mentionedBanks.every(name => /^\d{6}$/.test(name)))) {
    const qrBankNorm = normalizeBank(qrReport.bank ?? "");
    const qrBin = qrReport.bin ?? "";
    const matchesBank = bankName => {
      const norm = normalizeBank(bankName);
      return (qrBankNorm && (norm === qrBankNorm || qrReport.aliases?.some(alias => normalizeBank(alias) === norm))) || (qrBin && bankName.includes(qrBin));
    };
    const matched = mentionedBanks.some(matchesBank);
    if (!matched) {
      const qrLabel = qrReport.bank ?? `BIN ${qrReport.bin}`;
      reasons.push({
        code: "QR_MISMATCH",
        severity: "critical",
        message: `Ngân hàng trong nội dung (${mentionedBanks[0]}) không khớp với mã VietQR (${qrLabel}).`,
        evidence: `bank:${mentionedBanks[0]}!=${qrLabel}`,
      });
    } else if (!mentionedBanks.every(matchesBank)) ambiguous();
  }

  const accountReferences = [
    ...(Array.isArray(extracted.accounts) ? extracted.accounts : []),
    ...(extracted.account ? [extracted.account] : []),
  ].map(normalizeAccount).filter(Boolean);
  const mentionedAccounts = accountReferences.filter(account => account.length > 4);
  if (accountReferences.some(account => account.length <= 4)) reasons.push({
    code: "QR_REFERENCE_INCOMPLETE", severity: "warning",
    message: "Thông tin tài khoản đối chiếu chưa đầy đủ. Hãy xác minh trên ứng dụng ngân hàng.",
  });

  if (mentionedAccounts.length > 0 && qrReport.account) {
    const qrAccountNorm = normalizeAccount(qrReport.account);
    const matched = mentionedAccounts.some(acc => acc === qrAccountNorm);
    if (!matched) {
      const maskedQr = maskAccount(qrReport.account);
      const maskedText = maskAccount(mentionedAccounts[0]);
      reasons.push({
        code: "QR_MISMATCH",
        severity: "critical",
        message: `Số tài khoản trong nội dung (${maskedText}) không khớp với tài khoản nhận trong VietQR (${maskedQr}).`,
        evidence: `account:${maskedText}!=${maskedQr}`,
      });
    } else if (!mentionedAccounts.every(acc => acc === qrAccountNorm)) ambiguous();
  }

  const suffixes = (Array.isArray(extracted.accountLast4) ? extracted.accountLast4 : [])
    .filter(value => typeof value === "string" && /^\d{4}$/.test(value));
  if (suffixes.length && qrReport.account) {
    const matched = suffixes.some(suffix => qrReport.account.endsWith(suffix));
    if (!matched) reasons.push({
      code: "QR_MISMATCH", severity: "critical",
      message: `Đuôi tài khoản trong nội dung không khớp với tài khoản nhận trong VietQR (${maskAccount(qrReport.account)}).`,
      evidence: `account-suffix:****!=${maskAccount(qrReport.account)}`,
    });
    else if (!suffixes.every(suffix => qrReport.account.endsWith(suffix))) ambiguous();
  }

  const mentionedAmounts = [
    ...(Array.isArray(extracted.amounts) ? extracted.amounts : []),
    ...(extracted.amount !== undefined && extracted.amount !== null ? [extracted.amount] : []),
  ].map(parseAmountValue).filter(amount => amount !== null);

  if (mentionedAmounts.length > 0 && qrReport.amount !== null && qrReport.amount !== undefined) {
    const matched = mentionedAmounts.some(amount => Math.abs(amount - qrReport.amount) < 0.01);
    if (!matched) {
      reasons.push({
        code: "QR_MISMATCH",
        severity: "critical",
        message: `Số tiền trong nội dung (${formatVnd(mentionedAmounts[0])}) không khớp với số tiền ghi trong VietQR (${formatVnd(qrReport.amount)}).`,
        evidence: `amount:${mentionedAmounts[0]}!=${qrReport.amount}`,
      });
    } else if (!mentionedAmounts.every(amount => Math.abs(amount - qrReport.amount) < 0.01)) ambiguous();
  }

  return reasons;
}
