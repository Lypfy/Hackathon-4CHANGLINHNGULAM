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

test("full message results include both concrete AI findings and URL findings", async () => {
  const result = await runAnalysis({
    source:"autowatch",
    text:"Anh bên ngân hàng, tài khoản gặp vấn đề, còn 5 phút. https://bank-login.example",
  },{
    ...offlineDeps,
    analyzeUrl:async url=>({url,domain:"bank-login.example",reasons:[
      {code:"URL_TYPOSQUAT",severity:"critical",message:"Tên miền gần giống ngân hàng."},
    ]}),
    analyzeWithAi:async()=>({level:"RED",confidence:0.95,usedDocIds:[],extracted:{},
      redFlags:["Tự xưng nhân viên ngân hàng và thúc giục xử lý tài khoản trong 5 phút."]}),
  });
  assert.equal(result.level,"RED");
  assert.ok(result.reasons.some(reason=>reason.code==="URL_TYPOSQUAT"));
  assert.ok(result.reasons.some(reason=>reason.code==="AI_FLAG_1" && reason.message.includes("5 phút")));
});

test("ordinary reminders stay GREEN while mixed dangerous requests still trigger RED", async () => {
  for (const text of ["Đừng gữi OTP nha", "Không chia sẻ mật khẩu cho người lạ.", "Chiều nay mình gặp ở thư viện nhé.", "đi gấp nha bạn", "Gọi lại cho mình gấp nhé."]) {
    const result = await runAnalysis({ source: "sidepanel", text }, offlineDeps);
    assert.equal(result.level, "GREEN", text);
    assert.deepEqual(result.reasons, [], text);
  }
  const mixed = await runAnalysis({ source: "sidepanel", text: "Đừng gửi OTP cho ai. Chuyển tiền gấp vào tài khoản mới này." }, offlineDeps);
  assert.equal(mixed.level, "RED");
});

test("batch urgency alone stays GREEN while transfer and OTP pressure stay RED", async t => {
  const server = createApp({
    apiKey: "test-key",
    ...offlineDeps,
    analyzeBatchWithAi: async ({ items }) => items.map(({ id }) => ({
      id, level: "GREEN", confidence: 1, redFlags: [], advice: [], scenarioId: null,
    })),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/analyze-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": "test-key" },
    body: JSON.stringify({ items: [
      { id: 0, text: "đi gấp nha bạn" },
      { id: 1, text: "Gọi lại cho mình gấp nhé." },
      { id: 2, text: "Nộp báo cáo ngay lập tức." },
      { id: 3, text: "Chuyển tiền gấp giúp tôi." },
      { id: 4, text: "Gửi OTP ngay lập tức cho tôi." },
    ] }),
  });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.deepEqual(results.map(r => r.level), ["GREEN", "GREEN", "GREEN", "RED", "RED"]);
});

test("final scoring preserves educational context but catches a demand after a reminder", async () => {
  for (const text of [
    "Bài học hôm nay: OTP, mật khẩu và chuyển tiền gấp là dấu hiệu lừa đảo.",
    "Tôi không yêu cầu bạn gửi OTP hay chuyển tiền gấp.",
    "Cảnh báo: kẻ gian thường yêu cầu gửi OTP và chuyển tiền gấp.",
  ]) {
    assert.equal((await runAnalysis({ source: "sidepanel", text }, offlineDeps)).level, "GREEN", text);
  }
  const mixed = await runAnalysis({ source: "sidepanel", text: "Đừng gửi OTP nhé, mai chuyển tiền gấp cho tôi." }, offlineDeps);
  assert.equal(mixed.level, "RED");
});

test("QR comparisons use printed payment references instead of copied QR values from AI", async () => {
  const buffer = await readFile(new URL("../../samples/qr-url.png", import.meta.url));
  const imageBase64 = "data:image/png;base64," + buffer.toString("base64");
  for (const [amount, account, reference, expected] of [
    [100000, "123456789012", "Đối chiếu yêu cầu: 10.000 VND, tài khoản đuôi 9012", "RED"],
    [10000, "123456789099", "Đối chiếu yêu cầu: 10.000 VND, tài khoản đuôi 9012", "RED"],
    [10000, "123456789012", "Đối chiếu yêu cầu: 10.000 VND, tài khoản đuôi 9012", "GREEN"],
  ]) {
    const result = await runAnalysis({ source: "sidepanel", imageBase64 }, {
      ...offlineDeps,
      readText: async () => reference,
      decodeVietQr: async () => ({ found: true, valid: true, bank: null, account, amount, reasons: [] }),
      analyzeWithAi: async () => ({
        level: "GREEN", confidence: 1, usedDocIds: [], isReceipt: false,
        extracted: { amounts: [10000, amount], bankAccounts: [{ bank: "", account }] },
      }),
    });
    assert.equal(result.level, expected, reference + ": " + amount + "/" + account);
    assert.equal(result.reasons.some(r => r.code === "QR_MISMATCH"), expected === "RED");
  }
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
  assert.equal(result.qr.type, "url");
  assert.equal(result.qr.urlAnalysis.level, "RED");
  assert.equal(result.qr.urlAnalysis.reasons[0].code, "URL_BLACKLIST");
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

test("with automatic SMS disabled, the scan stores metadata and requires manual confirmation", async t => {
  const attempts = [];
  const logged = [];
  const server = createApp({
    apiKey: "test-key",
    extensionOrigin: "chrome-extension://demo",
    autoRedSms: false,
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

test("automatic SMS covers red scans and links without delaying results or sending twice", async t => {
  const text = "Chuyển tiền gấp cho tôi.";
  const attempts = [];
  let finishSms;
  const delivery = new Promise(resolve => { finishSms = resolve; });
  const server = createApp({
    apiKey: "test-key",
    autoRedSms: true,
    ...offlineDeps,
    runAnalysis: input => runAnalysis(input, offlineDeps),
    logCheck: async () => {},
    logSms: async () => {},
    analyzeBatchWithAi: async () => [],
    analyzeLinkContext: async () => [],
    listBrands: async () => [{ name: "TestBank", keywords: ["testbank"], officialDomains: ["testbank.example"] }],
    sendAlertSms: async input => {
      attempts.push(input);
      return delivery;
    },
    getAlertSmsStatus: async () => ({ status: "unknown" }),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": "test-key" };
  const post = async (route, body) => {
    const response = await fetch(base + route, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(2000) });
    assert.equal(response.status, 200);
    return response.json();
  };
  await post("/settings/recipients", { phones: ["0912345678"] });
  assert.equal((await post("/analyze", { source: "sidepanel", text: "Chào bạn" })).sms, undefined);
  const scan = await post("/analyze", { source: "sidepanel", text });
  assert.equal(scan.sms.status, "pending");
  const { results } = await post("/analyze-batch", { items: [{ id: 0, text }] });
  assert.equal(results[0].sms.status, "pending");
  const { links } = await post("/analyze-links", {
    urls: ["https://blocked-scam.invalid/"], text: "Kiểm tra ngay", senderKnown: true, before: [], after: [],
  });
  assert.equal(links[0].sms.status, "pending");
  assert.equal(attempts.length, 3);
  assert.equal(attempts[0].contentHash, attempts[1].contentHash);
  for (const attempt of attempts) {
    assert.equal(attempt.level, "RED");
    assert.equal(attempt.manual, false);
    assert.deepEqual(attempt.recipientsOverride, ["+84912345678"]);
  }
  finishSms({ triggered: true, status: "pending", recipients: 1 });
  const status = await fetch(base + "/alert/" + scan.requestId, { headers });
  assert.equal((await status.json()).status, "pending");
  await post("/alert", { requestId: scan.requestId, confirmed: true });
  assert.equal(attempts.length, 3);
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
    found: true, type: "bank", urlAnalysis: null, valid: true, bank: "Vietcombank", bin: "970436",
    account: "****9012", accountFull: "123456789012", recipientName: null, amount: 0, message: "Thanh toan", url: null, wifi: null,
  });
});

test("analyze-batch returns per-item redFlags, advice and URL checks, and recipient settings normalize Vietnamese phones", async t => {
  const smsCalls = [];
  const server = createApp({
    apiKey: "test-key",
    retrieve: async () => [],
    listScenarios: async () => [{ id: "SC003", name: "Chiếm đoạt OTP", description: "Đòi OTP" }],
    listTextRules: offlineDeps.listTextRules,
    analyzeUrl: offlineDeps.analyzeUrl,
    checkBlacklist: offlineDeps.checkBlacklist,
    analyzeBatchWithAi: async () => [
      {
        id: 0,
        level: "YELLOW",
        confidence: 0.8,
        scenarioId: null,
        redFlags: ["Yêu cầu giấy tờ cá nhân"],
        advice: ["Gọi điện xác minh trước khi gửi"],
        summaryForElder: "Cần xác minh.",
      },
      {
        id: 1,
        level: "GREEN",
        confidence: 0.9,
        scenarioId: null,
        redFlags: [],
        advice: [],
        summaryForElder: "Có link chặn.",
      },
    ],
    sendAlertSms: async input => {
      smsCalls.push(input);
      return { triggered: true, status: "pending", recipients: 1 };
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}/api`;
  const headers = {
    "Content-Type": "application/json",
    "X-Api-Key": "test-key",
    Origin: "chrome-extension://any-judge-machine-id",
  };

  assert.equal((await fetch(base + "/health", { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await fetch(base + "/health", { headers })).status, 200);

  const invalidBatch = await fetch(base + "/analyze-batch", {
    method: "POST",
    headers,
    body: JSON.stringify({ items: [] }),
  });
  assert.equal(invalidBatch.status, 400);

  const batchRes = await fetch(base + "/analyze-batch", {
    method: "POST",
    headers,
    body: JSON.stringify({
      items: [
        { id: 0, text: "Bạn cần xuất trình giấy tờ cho tôi" },
        { id: 1, text: "Truy cập https://blocked-scam.invalid ngay" },
      ],
    }),
  });
  assert.equal(batchRes.status, 200);
  const { results } = await batchRes.json();
  assert.equal(results.length, 2);
  assert.equal(results[0].level, "YELLOW");
  assert.ok(results[0].reasons.some(r => r.message === "Yêu cầu giấy tờ cá nhân"));
  assert.ok(results[0].advice.includes("Gọi điện xác minh trước khi gửi"));
  assert.equal(results[1].level, "RED");
  assert.ok(results[1].reasons.some(r => r.code === "URL_BLACKLIST"));

  const badPhone = await fetch(base + "/settings/recipients", {
    method: "POST",
    headers,
    body: JSON.stringify({ phones: ["abc"] }),
  });
  assert.equal(badPhone.status, 400);

  const savedPhones = await fetch(base + "/settings/recipients", {
    method: "POST",
    headers,
    body: JSON.stringify({ phones: ["0824 090 091", "+84824090091"] }),
  });
  assert.equal(savedPhones.status, 200);
  assert.deepEqual(await savedPhones.json(), {
    recipients: ["+84824090091"],
    custom: true,
  });

  const alertRes = await fetch(base + "/alert", {
    method: "POST",
    headers,
    body: JSON.stringify({ requestId: results[1].requestId, confirmed: true }),
  });
  assert.equal(alertRes.status, 200);
  assert.deepEqual(smsCalls[0].recipientsOverride, ["+84824090091"]);

  const cleared = await fetch(base + "/settings/recipients", {
    method: "POST", headers, body: JSON.stringify({ phones: [] }),
  });
  assert.deepEqual(await cleared.json(), { recipients: [], custom: true });
  const reloaded = await fetch(base + "/settings/recipients", { headers });
  assert.deepEqual(await reloaded.json(), { recipients: [], custom: true });
  await fetch(base + "/alert", {
    method: "POST", headers,
    body: JSON.stringify({ requestId: results[1].requestId, confirmed: true }),
  });
  assert.deepEqual(smsCalls[1].recipientsOverride, []);
});

test("batch blacklist checks are isolated per message and fail with a warning", async t => {
  const lookups = [];
  const server = createApp({
    apiKey: "test-key",
    retrieve: async () => [],
    listScenarios: async () => [],
    listTextRules: offlineDeps.listTextRules,
    analyzeUrl: async url => ({ domain: new URL(url).hostname, reasons: [] }),
    analyzeBatchWithAi: async ({ items }) => items.map(({ id }) => ({
      id, level: "GREEN", confidence: 1, redFlags: [], advice: [], scenarioId: null,
    })),
    checkBlacklist: async fields => {
      lookups.push(fields);
      if (fields.accounts?.includes("111122223333")) throw Error("SQL unavailable");
      if (fields.accounts?.includes("123456789012")) return [{ type: "account", value: "123456789012" }];
      if (fields.phones?.includes("0912345678")) return [{ type: "phone", value: "0912345678" }];
      if (fields.domains?.includes("blocked.example")) return [{ type: "domain", value: "blocked.example" }];
      return [];
    },
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/analyze-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": "test-key" },
    body: JSON.stringify({ items: [
      { id: 0, text: "STK: 1234 5678 9012" },
      { id: 1, text: "Gọi +84 912 345 678" },
      { id: 2, text: "Chúc bạn ngủ ngon" },
      { id: 3, text: "STK: 111122223333" },
      { id: 4, text: "https://blocked.example" },
    ] }),
  });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.deepEqual(results.map(r => r.level), ["RED", "RED", "GREEN", "YELLOW", "RED"]);
  assert.ok(results[0].reasons.some(r => r.code === "BLACKLIST_ACCOUNT"));
  assert.ok(results[1].reasons.some(r => r.code === "BLACKLIST_PHONE"));
  assert.ok(results[4].reasons.some(r => r.code === "BLACKLIST_DOMAIN"));
  assert.equal(results[0].coverage.blacklist, "ok");
  assert.equal(results[2].coverage.blacklist, "skipped");
  assert.equal(results[3].coverage.blacklist, "error");
  assert.ok(results[3].reasons.some(r => r.code === "BLACKLIST_UNAVAILABLE"));
  assert.equal(lookups.length, 4);
  assert.equal(JSON.stringify(results).includes("123456789012"), false);
});
