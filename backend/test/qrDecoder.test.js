import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Jimp } from "jimp";

import { checkQrMismatch, decodeVietQr, describeQr, parseEmvCo } from "../src/services/qrDecoder.js";

const banks = JSON.parse(
  await readFile(new URL("../data/banks.json", import.meta.url), "utf8"),
);

function tlv(id, value) {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function crc16Ccitt(body) {
  let crc = 0xffff;
  for (const byte of Buffer.from(body, "utf8")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function buildVietQr({
  aid = "A000000727",
  bin = "970436",
  account = "123456789012",
  amount = "200000",
  message = "Chuyen khoan",
  lowercaseCrc = false,
} = {}) {
  const beneficiary = tlv("00", bin) + tlv("01", account);
  const tag38 = tlv("00", aid) + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const tag62 = message ? tlv("62", tlv("08", message)) : "";
  const body =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", tag38) +
    tlv("53", "704") +
    (amount ? tlv("54", String(amount)) : "") +
    tlv("58", "VN") +
    tag62 +
    "6304";
  const crc = crc16Ccitt(body);
  return body + (lowercaseCrc ? crc.toLowerCase() : crc);
}

test("parseEmvCo parses valid VietQR fields including bank name, amount and message", () => {
  const payload = buildVietQr({ amount: "200000", message: "Thanh toan don" });
  const parsed = parseEmvCo(payload, banks);
  assert.deepEqual(parsed, {
    isVietQr: true,
    validCrc: true,
    bin: "970436",
    bank: "Vietcombank",
    account: "123456789012",
    amount: 200000,
    message: "Thanh toan don",
  });
});

test("parseEmvCo and describeQr mask account numbers and accept lowercase VietQR hex/AID", async () => {
  const payload = buildVietQr({ aid: "a000000727", lowercaseCrc: true });
  const parsed = parseEmvCo(payload, banks);
  assert.equal(parsed.isVietQr, true);
  assert.equal(parsed.validCrc, true);
  assert.equal(parsed.bank, "Vietcombank");

  const signals = await describeQr(payload, { banks });
  assert.ok(signals.some(signal => signal.includes("Vietcombank") && signal.includes("9012")));
  assert.ok(signals.every(signal => !signal.includes("123456789012")));
});

test("decodeVietQr returns QR_INFO with masked account for a valid VietQR", async () => {
  const blank = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");
  const payload = buildVietQr({ amount: "200000" });
  const result = await decodeVietQr(blank, { banks, aliases: ["VCB"], scanner: () => payload });

  assert.equal(result.found, true);
  assert.equal(result.valid, true);
  assert.equal(result.qrUrl, null);
  assert.equal(result.bin, "970436");
  assert.equal(result.bank, "Vietcombank");
  assert.equal(result.account, "123456789012");
  assert.equal(result.amount, 200000);
  assert.equal(result.reasons[0].code, "QR_INFO");
  assert.equal(result.reasons[0].severity, "info");
  assert.ok(result.reasons[0].message.includes("****9012"));
  assert.equal(result.reasons[0].message.includes("123456789012"), false);
});

test("decodeVietQr returns QR_CRC_INVALID warning when CRC is broken", async () => {
  const blank = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");
  const payload = buildVietQr().slice(0, -4) + "0000";
  const result = await decodeVietQr(blank, { banks, aliases: ["VCB"], scanner: () => payload });

  assert.equal(result.found, true);
  assert.equal(result.valid, false);
  assert.equal(result.reasons[0].code, "QR_CRC_INVALID");
  assert.equal(result.reasons[0].severity, "warning");
});

test("decodeVietQr flags blacklisted account as critical QR_ACCOUNT_BLACKLIST", async () => {
  const blank = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");
  const payload = buildVietQr({ account: "999988887777" });
  const result = await decodeVietQr(blank, {
    banks,
    blacklistAccounts: ["999988887777"],
    scanner: () => payload,
  });

  assert.equal(result.found, true);
  assert.equal(result.valid, true);
  const hit = result.reasons.find(reason => reason.code === "QR_ACCOUNT_BLACKLIST");
  assert.ok(hit);
  assert.equal(hit.severity, "critical");
  assert.equal(hit.message.includes("999988887777"), false);
});

test("checkQrMismatch flags critical QR_MISMATCH for bank, account and amount mismatches", async () => {
  const blank = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");
  const payload = buildVietQr({ bin: "970436", account: "123456789012", amount: "200000" });
  const qrReport = await decodeVietQr(blank, { banks, aliases: ["VCB"], scanner: () => payload });

  assert.deepEqual(
    checkQrMismatch(qrReport, { bank: "VCB", account: "123456789012", amount: 200000 }),
    [],
  );

  const bankMismatch = checkQrMismatch(qrReport, { bank: "Techcombank" });
  assert.equal(bankMismatch.length, 1);
  assert.equal(bankMismatch[0].code, "QR_MISMATCH");
  assert.equal(bankMismatch[0].severity, "critical");

  const accountMismatch = checkQrMismatch(qrReport, { accounts: ["000011112222"] });
  assert.equal(accountMismatch.length, 1);
  assert.equal(accountMismatch[0].code, "QR_MISMATCH");
  assert.equal(accountMismatch[0].severity, "critical");

  // Key demo scenario: VietQR says 200,000 VND while chat asks for 500,000 VND.
  const amountMismatch = checkQrMismatch(qrReport, { amount: 500000 });
  assert.equal(amountMismatch.length, 1);
  assert.equal(amountMismatch[0].code, "QR_MISMATCH");
  assert.equal(amountMismatch[0].severity, "critical");
});

test("decodeVietQr extracts qrUrl from real URL QR images without crashing", async () => {
  const buffer = await readFile(new URL("../../samples/qr-url.png", import.meta.url));
  const realResult = await decodeVietQr(buffer, { banks });
  assert.equal(realResult.found, true);
  assert.equal(realResult.valid, false);
  assert.match(realResult.qrUrl, /^https?:\/\//i);
  assert.equal(realResult.reasons[0].code, "QR_URL");

  const blank = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");
  const mockUrl = await decodeVietQr(blank, {
    banks,
    scanner: () => "https://vcb-xacminh.top",
  });
  assert.equal(mockUrl.found, true);
  assert.equal(mockUrl.qrUrl, "https://vcb-xacminh.top");
  assert.equal(mockUrl.valid, false);
});

test("conflicting QR references require review even when one amount matches", () => {
  const qr = { found: true, valid: true, account: "123456789012", amount: 100000 };
  const reasons = checkQrMismatch(qr, { amounts: [10000, 100000] });
  assert.ok(reasons.some(reason => reason.code === "QR_REFERENCE_AMBIGUOUS" && reason.severity === "warning"));
  assert.equal(reasons.some(reason => reason.severity === "critical"), false);
  assert.deepEqual(checkQrMismatch(qr, { amounts: [100000, 100000] }), []);
});

test("QR account suffixes are compared as suffixes and never treated as full accounts", () => {
  const qr = { found: true, valid: true, account: "123456789012", amount: 10000 };
  assert.deepEqual(checkQrMismatch(qr, { accountLast4: ["9012"] }), []);
  const mismatch = checkQrMismatch(qr, { accountLast4: ["9099"] });
  assert.ok(mismatch.some(reason => reason.code === "QR_MISMATCH" && reason.severity === "critical"));
  assert.equal(checkQrMismatch(qr, { accounts: ["9012"] }).some(reason => reason.severity === "critical"), false);
});

test("decodeVietQr handles plain-text QR, images with no QR, and corrupt buffers safely", async () => {
  const blank = await new Jimp({ width: 64, height: 64, color: 0xffffffff }).getBuffer("image/png");

  const plainText = await decodeVietQr(blank, {
    banks,
    scanner: () => "thong tin giao dich thuong",
  });
  assert.equal(plainText.found, true);
  assert.equal(plainText.valid, false);
  assert.equal(plainText.qrUrl, null);
  assert.equal(plainText.reasons[0].code, "QR_PLAIN_TEXT");
  assert.equal(plainText.reasons[0].severity, "info");

  const noQr = await decodeVietQr(blank, { banks });
  assert.equal(noQr.found, false);
  assert.equal(noQr.payload, null);
  assert.deepEqual(noQr.reasons, []);

  const corrupt = await decodeVietQr(Buffer.from("not-an-image"), { banks });
  assert.equal(corrupt.found, false);
  assert.deepEqual(corrupt.reasons, []);
});

test("Wi-Fi QR preserves escaped network names and passwords", async () => {
  const report = await decodeVietQr({ bitmap: {} }, {
    scanner: () => String.raw`WIFI:T:WPA;S:Home\;Net;P:pass\;word;;`,
  });
  assert.equal(report.found, true);
  assert.deepEqual(report.wifi, { ssid: "Home;Net", password: "pass;word", authentication: "WPA" });
  assert.equal(report.reasons[0].code, "QR_WIFI");
});
