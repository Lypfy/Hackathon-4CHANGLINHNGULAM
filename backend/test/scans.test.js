import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { Jimp, loadFont } from "jimp";
import { SANS_64_BLACK } from "jimp/fonts";

import { createApp } from "../src/app.js";
import { describeQr } from "../src/services/qrDecoder.js";

let server;
let baseUrl;

before(async () => {
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address.");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
});

function scan(body, origin = "chrome-extension://demo") {
  return fetch(`${baseUrl}/api/v1/scans`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body,
  });
}

test("GET /health returns the extension-compatible health contract", async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("existing text samples retain their risk levels and response fields", async t => {
  const path = new URL("../../samples/text.json", import.meta.url);
  const cases = JSON.parse(await readFile(path, "utf8"));
  for (const entry of cases) {
    await t.test(entry.id, async () => {
      const response = await scan(JSON.stringify({ text: entry.text }));
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.risk, entry.expected_risk);
      assert.ok(result.signals.every(signal => typeof signal === "string"));
      assert.equal(typeof result.action, "string");
    });
  }
});

test("scan rejects invalid origins, invalid JSON and excessive input", async () => {
  for (const [body, origin, status] of [
    ['{"text":"OTP"}', "https://example.com", 403],
    ['{"text":', undefined, 400],
    ['{"text":" "}', undefined, 422],
    [JSON.stringify({ text: "a".repeat(3001) }), undefined, 422],
    [JSON.stringify({ text: "a".repeat(33000) }), undefined, 413],
  ]) {
    const response = await scan(body, origin);
    assert.equal(response.status, status);
    const error = await response.json();
    assert.equal(typeof error.detail, "string");
  }
});

test("deep scan keeps the local result when Gemini is unavailable", async () => {
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const response = await scan(JSON.stringify({ text: "Gửi OTP ngay lập tức", mode: "deep" }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.risk, "red");
    assert.equal(result.aiReport, null);
    assert.deepEqual(result.coverage, { rag: "error", ai: "error" });
  } finally {
    if (key !== undefined) process.env.GEMINI_API_KEY = key;
  }
});

function scanImage(body, type = "image/png") {
  return fetch(`${baseUrl}/api/v1/scans/image`, {
    method: "POST",
    headers: { "Content-Type": type, Origin: "chrome-extension://demo" },
    body: new Uint8Array(body),
  });
}

test("scans a QR image containing a web link without opening the link", async () => {
  const buffer = await readFile(new URL("../../samples/qr-url.png", import.meta.url));
  const response = await scanImage(buffer);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.risk, "yellow");
  assert.match(result.signals[0], /Mã QR chứa đường link/);
  assert.equal(JSON.stringify(result).includes("example.com"), false);
});

test("OCR reads text locally from a JPEG with no QR", { timeout: 30000 }, async () => {
  const font = await loadFont(SANS_64_BLACK);
  const image = new Jimp({ width: 550, height: 140, color: 0xffffffff });
  image.print({ font, x: 25, y: 35, text: "OTP 123456" });
  const response = await scanImage(await image.getBuffer("image/jpeg"), "image/jpeg");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.risk, "yellow");
  assert.ok(result.signals.some(signal => signal.includes("OTP")));
});

test("rejects broken and unsupported images", async () => {
  const bad = await scanImage(Buffer.from("broken"));
  assert.equal(bad.status, 422);
  await bad.json();
  const unsupported = await scanImage(Buffer.from("fake"), "image/gif");
  assert.equal(unsupported.status, 415);
  await unsupported.json();
});

test("VietQR rejects a broken checksum and masks the account for a valid code", () => {
  const payload = "00020138560010A0000007270126000697043601121234567890120208QRIBFTTA53037045405100005802VN6304";
  assert.match(describeQr(payload + "0000")[0], /CRC không hợp lệ/);
  // CRC-16/CCITT-FALSE for this synthetic payload.
  const signals = describeQr(payload + "3258");
  assert.ok(signals.some(signal => signal.includes("kết thúc bằng 9012")));
  assert.ok(signals.every(signal => !signal.includes("123456789012")));
});
