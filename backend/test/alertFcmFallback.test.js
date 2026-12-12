import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createApp } from "../src/app.js";
import { createFcmService } from "../src/services/fcmService.js";
import { runAnalysis } from "../src/services/orchestrator.js";
import { analyzeUrl } from "../src/services/urlAnalyzer.js";

const offlineDeps = {
  listScenarios: async () => [],
  listTextRules: async () => [],
  analyzeUrl: raw => analyzeUrl(raw, { brands: [], blacklistDomains: ["blocked-scam.invalid"], rdapFetcher: async () => null }),
  retrieve: async () => [],
  analyzeWithAi: async () => ({ level: "RED", confidence: 0.95, usedDocIds: [], extracted: {}, isReceipt: false }),
  checkBlacklist: async () => [],
};

test("FCM sends data message with ACK cancelling 30s SMS fallback", async t => {
  const pushCalls = [];
  const smsCalls = [];

  const server = createApp({
    apiKey: "test-key",
    extensionOrigin: "chrome-extension://demo",
    ackTimeoutMs: 120,
    isFcmConfigured: () => true,
    runAnalysis: input => runAnalysis(input, offlineDeps),
    sendAlertPush: async input => {
      pushCalls.push(input);
      return { ok: true, sent: input.tokens.length, invalidTokens: [] };
    },
    sendAlertSms: async input => {
      smsCalls.push(input);
      return { triggered: true, status: "pending", recipients: 1 };
    },
    getAlertSmsStatus: async () => ({ status: "sent" }),
    logCheck: async () => {},
    logSms: async () => {},
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}/api`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": "test-key" };

  // Đăng ký token máy người thân
  const regRes = await fetch(`${base}/devices/push-token`, {
    method: "POST",
    headers,
    body: JSON.stringify({ token: "fcm-guardian-token-123456", role: "guardian", familyCode: "482910" }),
  });
  assert.equal(regRes.status, 200);
  assert.equal((await regRes.json()).registered, true);

  // Phân tích tạo requestId
  const analyzeRes = await fetch(`${base}/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify({ source: "sidepanel", text: "https://blocked-scam.invalid" }),
  });
  const analyzed = await analyzeRes.json();

  // Cha/Mẹ bấm Hỏi người thân -> gửi FCM và chờ ACK
  const alertRes = await fetch(`${base}/alert`, {
    method: "POST",
    headers,
    body: JSON.stringify({ requestId: analyzed.requestId, confirmed: true, familyCode: "482910" }),
  });
  assert.equal(alertRes.status, 200);
  const alertBody = await alertRes.json();
  assert.equal(alertBody.status, "waiting_ack");
  assert.equal(pushCalls.length, 1);
  assert.equal(smsCalls.length, 0);

  // App người thân nhận FCM và gọi ACK trước hạn
  const ackRes = await fetch(`${base}/alert/${analyzed.requestId}/ack`, {
    method: "POST",
    headers,
  });
  assert.equal(ackRes.status, 200);
  assert.equal((await ackRes.json()).status, "push_delivered");

  // Đợi qua hạn timeout để chắc chắn SMS không bị gửi
  await sleep(180);
  assert.equal(smsCalls.length, 0);

  const statusRes = await fetch(`${base}/alert/${analyzed.requestId}`, { headers });
  assert.equal((await statusRes.json()).status, "push_delivered");
});

test("SMS fallback fires automatically when ACK is not received within timeout", async t => {
  const smsCalls = [];

  const server = createApp({
    apiKey: "test-key",
    extensionOrigin: "chrome-extension://demo",
    ackTimeoutMs: 80,
    isFcmConfigured: () => true,
    runAnalysis: input => runAnalysis(input, offlineDeps),
    sendAlertPush: async input => ({ ok: true, sent: input.tokens.length, invalidTokens: [] }),
    sendAlertSms: async input => {
      smsCalls.push(input);
      return { triggered: true, status: "pending", recipients: 1 };
    },
    getAlertSmsStatus: async () => ({ status: "delivered" }),
    logCheck: async () => {},
    logSms: async () => {},
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}/api`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": "test-key" };

  await fetch(`${base}/devices/push-token`, {
    method: "POST",
    headers,
    body: JSON.stringify({ token: "fcm-offline-guardian-token", role: "guardian" }),
  });

  const analyzedRes = await fetch(`${base}/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify({ source: "mobile", text: "https://blocked-scam.invalid" }),
  });
  assert.equal(analyzedRes.status, 200);
  const analyzed = await analyzedRes.json();
  assert.equal(analyzed.source, "mobile");

  const alertBody = await (await fetch(`${base}/alert`, {
    method: "POST",
    headers,
    body: JSON.stringify({ requestId: analyzed.requestId, confirmed: true }),
  })).json();
  assert.equal(alertBody.status, "waiting_ack");
  assert.equal(smsCalls.length, 0);

  await sleep(150);
  assert.equal(smsCalls.length, 1);

  const statusBody = await (await fetch(`${base}/alert/${analyzed.requestId}`, { headers })).json();
  assert.equal(statusBody.status, "delivered");
});

test("fcmService reports unconfigured cleanly when service account is absent", async () => {
  const fcm = createFcmService({ env: {}, exists: () => false });
  assert.equal(fcm.isConfigured(), false);
  const res = await fcm.sendAlertPush({
    tokens: ["token-1234567890"],
    requestId: "req-1",
    level: "RED",
    headline: "Nguy hiểm",
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "not_configured");
});

test("POST /api/alert/push notifies guardian via FCM without triggering SMS", async t => {
  const pushCalls = [];
  const smsCalls = [];

  const server = createApp({
    apiKey: "test-key",
    ackTimeoutMs: 50,
    isFcmConfigured: () => true,
    runAnalysis: input => runAnalysis(input, offlineDeps),
    sendAlertPush: async input => {
      pushCalls.push(input);
      return { ok: true, sent: input.tokens.length, invalidTokens: [] };
    },
    sendAlertSms: async input => {
      smsCalls.push(input);
      return { triggered: true, status: "pending", recipients: 1 };
    },
    logCheck: async () => {},
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}/api`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": "test-key" };

  await fetch(`${base}/devices/push-token`, {
    method: "POST",
    headers,
    body: JSON.stringify({ token: "fcm-guardian-token-abcdef", role: "guardian", familyCode: "112233" }),
  });

  const analyzedRes = await fetch(`${base}/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify({ source: "mobile", text: "https://blocked-scam.invalid" }),
  });
  assert.equal(analyzedRes.status, 200);
  const analyzed = await analyzedRes.json();
  assert.equal(analyzed.source, "mobile");

  const pushRes = await fetch(`${base}/alert/push`, {
    method: "POST",
    headers,
    body: JSON.stringify({ requestId: analyzed.requestId, familyCode: "112233" }),
  });
  assert.equal(pushRes.status, 200);
  const pushBody = await pushRes.json();
  assert.equal(pushBody.status, "push_sent");
  assert.equal(pushCalls.length, 1);
  assert.equal(pushCalls[0].requiresAck, false);

  await sleep(100);
  assert.equal(smsCalls.length, 0);
});
