import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createApp } from "../src/app.js";
import { runAnalysis } from "../src/services/orchestrator.js";
import { analyzeUrl } from "../src/services/urlAnalyzer.js";
import { getRequestMeta } from "../src/utils/requestCache.js";

const offlineDeps = {
  listScenarios: async () => [],
  listTextRules: async () => JSON.parse(await readFile(new URL("../data/text_rules.json", import.meta.url), "utf8")),
  analyzeUrl: raw => analyzeUrl(raw, { brands: [], blacklistDomains: ["blocked-scam.invalid"], rdapFetcher: async () => null }),
  retrieve: async () => [],
  analyzeWithAi: async () => ({ level: "GREEN", confidence: 0.9, usedDocIds: [], extracted: {}, isReceipt: false }),
  checkBlacklist: async () => [],
};

test("ordinary reminders stay GREEN while mixed dangerous requests still trigger RED", async () => {
  for (const text of ["Đừng gữi OTP nha", "Không chia sẻ mật khẩu cho người lạ.", "Chiều nay mình gặp ở thư viện nhé."]) {
    const result = await runAnalysis({ source: "sidepanel", text }, offlineDeps);
    assert.equal(result.level, "GREEN", text);
    assert.deepEqual(result.reasons, [], text);
  }
  const mixed = await runAnalysis({ source: "sidepanel", text: "Đừng gửi OTP cho ai. Chuyển tiền gấp vào tài khoản mới này." }, offlineDeps);
  assert.equal(mixed.level, "RED");
});

test("URL from an actual QR image goes through the second URL pass", async () => {
  const buffer = await readFile(new URL("../../samples/qr-url.png", import.meta.url));
  const visited = [];
  const result = await runAnalysis({ source: "sidepanel", imageBase64: `data:image/png;base64,${buffer.toString("base64")}` }, {
    ...offlineDeps,
    readText: async () => "",
    analyzeUrl: async raw => {
      visited.push(raw);
      return { domain: new URL(raw).hostname, reasons: [{ code: "URL_BLACKLIST", severity: "critical", message: "Tên miền bị chặn." }] };
    },
  });
  assert.equal(visited.length, 1);
  assert.equal(result.level, "RED");
  assert.equal(result.coverage.qr, "ok");
  assert.equal(result.coverage.url, "ok");
});

test("analysis shares a three-URL budget across text, OCR, QR and AI", async () => {
  const buffer = await readFile(new URL("../../samples/qr-url.png", import.meta.url));
  const visited = [];
  const result = await runAnalysis({
    source: "sidepanel", text: "https://first.example https://first.example#same",
    imageBase64: `data:image/png;base64,${buffer.toString("base64")}`,
  }, {
    ...offlineDeps,
    readText: async () => "https://first.example https://ocr.example",
    decodeVietQr: async () => ({ found: true, qrUrl: "https://qr.example", reasons: [] }),
    analyzeWithAi: async () => ({ level: "GREEN", extracted: { urls: ["https://ai.example"] }, usedDocIds: [] }),
    analyzeUrl: async raw => {
      visited.push(new URL(raw).hostname);
      return { domain: new URL(raw).hostname, reasons: [] };
    },
  });
  assert.deepEqual(visited, ["first.example", "qr.example", "ocr.example"]);
  assert.equal(result.coverage.url, "ok");
});

test("RAG failure passes empty context to AI, and failing URL scans keep successful critical reasons", async () => {
  let aiCalled = false;
  const result = await runAnalysis({ source: "sidepanel", text: "https://a.example https://blocked-scam.invalid" }, {
    ...offlineDeps,
    retrieve: async () => { throw Error("SQL offline"); },
    analyzeWithAi: async ({ docs }) => {
      aiCalled = true;
      assert.deepEqual(docs, []);
      return offlineDeps.analyzeWithAi();
    },
    analyzeUrl: async url => {
      if (url.includes("a.example")) throw Error("unavailable");
      return offlineDeps.analyzeUrl(url);
    },
  });
  assert.equal(aiCalled, true);
  assert.equal(result.coverage.rag, "error");
  assert.equal(result.coverage.ai, "ok");
  assert.equal(result.coverage.url, "error");
  assert.equal(result.level, "RED");
});

test("a failed AI service returns at least YELLOW", async () => {
  const result = await runAnalysis({ source: "sidepanel", text: "Hẹn gặp ngày mai" }, {
    ...offlineDeps, analyzeWithAi: async () => { throw Error("offline"); },
  });
  assert.equal(result.level, "YELLOW");
  assert.equal(result.coverage.ai, "error");
});

test("citations show only documents used by AI with an HTTP(S) source", async () => {
  const result = await runAnalysis({ source: "sidepanel", text: "Một tin nhắn cần xác minh" }, {
    ...offlineDeps,
    retrieve: async () => [
      { id: "KB046", title: "Nguồn đã dùng", source: "Cơ quan công bố", url: "https://example.org/046" },
      { id: "KB047", title: "Nguồn khác", source: "Cơ quan công bố", url: "https://example.org/047" },
      { id: "KB048", title: "URL sai", source: "Cơ quan công bố", url: "javascript:alert(1)" },
    ],
    analyzeWithAi: async () => ({ level: "GREEN", usedDocIds: [46, 48], extracted: {} }),
  });
  assert.deepEqual(result.citations.map(item => item.title), ["Nguồn đã dùng"]);
});

test("live HTTP route stores metadata and never sends SMS without explicit confirmation", async t => {
  const attempts = [];
  const logged = [];
  const server = createApp({
    apiKey: "test-key",
    extensionOrigin: "chrome-extension://demo",
    runAnalysis: input => runAnalysis(input, offlineDeps),
    logCheck: async meta => { logged.push(meta); throw Error("database offline"); },
    sendAlertSms: async input => {
      attempts.push(input);
      return { triggered: true, status: "pending", recipients: 1 };
    },
    getAlertSmsStatus: async () => ({ status: "delivered" }),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": "test-key" };
  const post = (route, data) => fetch(base + route, { method: "POST", headers, body: JSON.stringify(data) });
  const preflight = await fetch(base + "/analyze", {
    method: "OPTIONS", headers: { Origin: "chrome-extension://demo", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "chrome-extension://demo");
  assert.equal((await fetch(base + "/health", { headers: { Origin: "https://example.org" } })).status, 403);
  assert.equal((await fetch(base + "/alert/missing-id")).status, 401);
  const response = await post("/analyze", { source: "sidepanel", text: "https://blocked-scam.invalid" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.mode, "live");
  assert.equal(result.level, "RED");
  assert.equal(attempts.length, 0);
  const meta = getRequestMeta(result.requestId);
  assert.match(meta.hash, /^[a-f\d]{64}$/);
  assert.equal(logged[0].contentHash, meta.hash);
  assert.equal("text" in meta || "text" in logged[0], false);
  assert.equal((await post("/alert", { requestId: result.requestId })).status, 400);
  assert.equal((await post("/alert", { requestId: "missing-id", confirmed: true })).status, 404);
  assert.equal((await post("/alert", { requestId: result.requestId, confirmed: true, recipients: ["+84000000000"] })).status, 400);
  assert.equal(attempts.length, 0);
  const sent = await post("/alert", { requestId: result.requestId, confirmed: true });
  assert.equal((await sent.json()).status, "pending");
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].manual, true);
  const status = await fetch(`${base}/alert/${result.requestId}`, { headers });
  assert.equal((await status.json()).status, "delivered");
});

test("QR fields reach the Side Panel API response with account masking", async () => {
  const imageBase64 = "data:image/png;base64," + (await readFile(new URL("../../samples/qr-url.png", import.meta.url))).toString("base64");
  const result = await runAnalysis({ source: "sidepanel", imageBase64 }, {
    ...offlineDeps,
    readText: async () => "",
    decodeVietQr: async () => ({
      found: true, valid: true, bank: "Vietcombank", bin: "970436",
      account: "123456789012", amount: 0, message: "Thanh toan", qrUrl: null, reasons: [],
    }),
  });
  assert.deepEqual(result.qr, {
    found: true, valid: true, bank: "Vietcombank", bin: "970436",
    account: "****9012", amount: 0, message: "Thanh toan", url: null,
  });
});
