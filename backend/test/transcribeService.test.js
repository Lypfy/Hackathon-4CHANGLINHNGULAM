import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { TranscribeError, transcribeAudio } from "../src/services/transcribeService.js";

test("transcribeAudio validates payload and calls Groq Whisper endpoint", async () => {
  const sampleAudio = Buffer.alloc(512, 0x11).toString("base64");
  let capturedUrl = "";
  let capturedAuth = "";
  let capturedModel = "";
  let capturedLang = "";

  const res = await transcribeAudio(
    { audioBase64: `data:audio/mp4;base64,${sampleAudio}`, language: "vi" },
    {
      apiKey: "gsk-test-123",
      fetchImpl: async (url, init) => {
        capturedUrl = String(url);
        capturedAuth = String(init?.headers && "Authorization" in init.headers ? init.headers.Authorization : "");
        const body = /** @type {FormData} */ (init?.body);
        capturedModel = String(body.get("model"));
        capturedLang = String(body.get("language"));
        return new Response(JSON.stringify({ text: "Tôi là công an, hãy đọc mã OTP." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  );

  assert.equal(capturedUrl, "https://api.groq.com/openai/v1/audio/transcriptions");
  assert.equal(capturedAuth, "Bearer gsk-test-123");
  assert.equal(capturedModel, "whisper-large-v3-turbo");
  assert.equal(capturedLang, "vi");
  assert.equal(res.text, "Tôi là công an, hãy đọc mã OTP.");
});

test("transcribeAudio rejects unsupported MIME or missing GROQ_API_KEY", async () => {
  const sampleAudio = Buffer.alloc(512, 0x11).toString("base64");
  await assert.rejects(
    () => transcribeAudio({ audioBase64: `data:video/avi;base64,${sampleAudio}` }, { apiKey: "gsk-test" }),
    err => err instanceof TranscribeError && err.status === 400,
  );
  await assert.rejects(
    () => transcribeAudio({ audioBase64: sampleAudio }, { apiKey: "" }),
    err => err instanceof TranscribeError && err.status === 503,
  );
});

test("POST /api/transcribe enforces API key and returns transcribed text", async t => {
  const server = createApp({
    apiKey: "test-key",
    transcribeAudio: async () => ({ text: "Chuyển khoản ngay 5 triệu" }),
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}/api`;

  const unauth = await fetch(`${base}/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audioBase64: "AAAA" }),
  });
  assert.equal(unauth.status, 401);

  const ok = await fetch(`${base}/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": "test-key" },
    body: JSON.stringify({ audioBase64: Buffer.alloc(256, 1).toString("base64") }),
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { text: "Chuyển khoản ngay 5 triệu" });
});
