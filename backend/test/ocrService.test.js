import assert from "node:assert/strict";
import { test } from "node:test";
import { Jimp, loadFont } from "jimp";
import { SANS_32_BLACK } from "jimp/fonts";

import { ocrImage, readText, terminateOcrWorker } from "../src/services/ocrService.js";
import { extractPhonesAndAccounts, extractUrls } from "../src/utils/textExtract.js";

test("extractUrls and extractPhonesAndAccounts extract up to 3 URLs, phones and non-phone accounts", () => {
  const sample = [
    "Chuyen 200000 dong vao https://vcb-xacminh.top/login?ref=1, hoac http://scam.test.",
    "Hoac https://a.test https://b.test. OTP 123456.",
    "Goi 0901 234 567 hoac +84987654321. STK 123456789012 hoac TK 654321.",
  ].join("\n");

  assert.deepEqual(extractUrls(sample), [
    "https://vcb-xacminh.top/login?ref=1",
    "http://scam.test/",
    "https://a.test/",
  ]);
  assert.deepEqual(extractPhonesAndAccounts(sample), {
    phones: ["0901234567", "0987654321"],
    accounts: ["123456789012", "654321"],
  });
});

test("ocrService reuses a single worker across calls and resets after a timeout", async () => {
  await terminateOcrWorker();
  let created = 0;
  let terminated = 0;
  let shouldHang = true;

  const workerFactory = async () => {
    created++;
    return {
      async recognize() {
        if (shouldHang) {
          return new Promise(() => {});
        }
        return { data: { text: "Chuyen 0901234567 STK 9988776655 https://vcb-xacminh.top" } };
      },
      async terminate() {
        terminated++;
      },
    };
  };

  const png = await new Jimp({ width: 32, height: 32, color: 0xffffffff }).getBuffer("image/png");

  await assert.rejects(
    () => ocrImage(png, { workerFactory, timeoutMs: 25 }),
    error => error.status === 504,
  );
  assert.equal(created, 1);
  assert.equal(terminated, 1);

  shouldHang = false;
  const first = await ocrImage(png, { workerFactory, timeoutMs: 500 });
  const second = await ocrImage(png, { workerFactory, timeoutMs: 500 });

  assert.equal(created, 2);
  assert.deepEqual(first.urls, ["https://vcb-xacminh.top/"]);
  assert.deepEqual(first.phones, ["0901234567"]);
  assert.deepEqual(first.accounts, ["9988776655"]);
  assert.equal(second.text, first.text);

  await terminateOcrWorker();
});

test("ocrImage extracts text from a generated image buffer using the real Tesseract worker", { timeout: 30000 }, async () => {
  await terminateOcrWorker();
  const font = await loadFont(SANS_32_BLACK);
  const image = new Jimp({ width: 520, height: 120, color: 0xffffffff });
  image.print({ font, x: 20, y: 35, text: "OTP 654321" });
  const buffer = await image.getBuffer("image/png");

  const result = await ocrImage(buffer);
  assert.match(result.text, /OTP/i);
  assert.ok(Array.isArray(result.urls));
  assert.ok(Array.isArray(result.accounts));
  assert.ok(Array.isArray(result.phones));

  const plainText = await readText(image);
  assert.match(plainText, /OTP/i);

  await terminateOcrWorker();
});
