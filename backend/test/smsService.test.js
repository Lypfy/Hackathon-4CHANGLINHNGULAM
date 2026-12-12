import assert from "node:assert/strict";
import { test } from "node:test";

import { createSmsService } from "../src/services/smsService.js";

const minute = 60_000;
const hour = 60 * minute;
const recipient = "+12025550123";

function alert(id = "first", input = {}) {
  return {
    requestId: id,
    contentHash: `hash-${id}`,
    level: "RED",
    scenarioName: "Giả mạo ngân hàng",
    manual: true,
    ...input,
  };
}

function setup(fetcher = async () => accepted(), overrides = {}) {
  let time = 0;
  const env = {
    TEXTBEE_BASE_URL: "https://example.test/api/v1/",
    TEXTBEE_API_KEY: "test-key",
    TEXTBEE_DEVICE_ID: "test-device",
    ALERT_RECIPIENTS: recipient,
    APP_NAME: "Lá chắn",
    USER_NAME: "Đức",
    ...overrides,
  };

  const calls = [];
  const service = createSmsService({
    env,
    now: () => time,
    fetcher: (request, options) => {
      calls.push({ url: String(request), options });
      return fetcher(request, options);
    },
  });

  return {
    ...service,
    calls,
    advance: ms => {
      time += ms;
    },
  };
}

function accepted() {
  return Response.json({ data: { success: true, smsBatchId: "test-batch" } });
}

test("sends the configured recipients and RED template, returning pending and the batch ID", async () => {
  const sms = setup(undefined, {
    ALERT_RECIPIENTS: `${recipient}, +12025550124, ${recipient}`,
  });

  const result = await sms.sendAlertSms(alert());
  assert.deepEqual(result, {
    status: "pending",
    triggered: true,
    recipients: 2,
    smsBatchId: "test-batch",
  });

  assert.equal(sms.calls[0].url, "https://example.test/api/v1/gateway/send-sms");
  const options = sms.calls[0].options;
  assert.equal(options?.method, "POST");
  assert.equal(new Headers(options?.headers).get("x-api-key"), "test-key");
  assert.equal(new Headers(options?.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(options?.body)), {
    recipients: [recipient, "+12025550124"],
    deviceId: "test-device",
    message: "[La chan] CANH BAO: Duc vua gap noi dung LUA DAO (Gia mao ngan hang). Hay goi lai ngay. Khong chuyen tien.",
  });
});

test("uses the manual template for non-RED alerts and skips automatic non-RED alerts", async () => {
  const sms = setup();

  assert.equal(
    (await sms.sendAlertSms(alert("auto", { level: "YELLOW", manual: false }))).status,
    "not_needed",
  );
  assert.equal(
    (await sms.sendAlertSms(alert("manual", { level: "YELLOW" }))).status,
    "pending",
  );

  const body = JSON.parse(String(sms.calls[0].options?.body));
  assert.equal(
    body.message,
    "[La chan] Duc nho ban kiem tra giup mot noi dung dang ngo. Hay goi lai som.",
  );
  assert.equal(sms.calls.length, 1);
});

test("keeps long RED messages within 160 ASCII characters and preserves the advice", async () => {
  const sms = setup(undefined, {
    APP_NAME: "Ứng dụng ".repeat(40),
    USER_NAME: "Nguyễn ".repeat(40),
  });

  await sms.sendAlertSms(alert("long", { scenarioName: "Lừa đảo 📵 ".repeat(40) }));

  const { message } = JSON.parse(String(sms.calls[0].options?.body));
  assert.match(message, /^[ -~]{1,160}$/);
  assert.match(message, /Khong chuyen tien\.$/);
});

test("blocks a second SMS to the same recipient until 60 seconds have passed", async () => {
  const sms = setup();
  await sms.sendAlertSms(alert());

  sms.advance(minute - 1);
  assert.equal((await sms.sendAlertSms(alert("second"))).status, "rate_limited");
  assert.equal(sms.calls.length, 1);

  sms.advance(1);
  assert.equal((await sms.sendAlertSms(alert("second"))).status, "pending");
});

test("blocks identical content for five minutes even when the request ID changes", async () => {
  const sms = setup();
  await sms.sendAlertSms(alert());

  sms.advance(5 * minute - 1);
  const repeated = alert("second", { contentHash: "hash-first" });
  assert.equal((await sms.sendAlertSms(repeated)).status, "duplicate");
  assert.equal(sms.calls.length, 1);

  sms.advance(1);
  assert.equal((await sms.sendAlertSms(repeated)).status, "pending");
});

test("counts each recipient against the ten-SMS rolling hourly limit", async () => {
  const sms = setup(undefined, {
    ALERT_RECIPIENTS: `${recipient},+12025550124,+12025550125`,
  });

  for (let index = 0; index < 3; index++) {
    assert.equal((await sms.sendAlertSms(alert(String(index)))).status, "pending");
    sms.advance(minute);
  }

  assert.equal((await sms.sendAlertSms(alert("fourth"))).status, "rate_limited");
  assert.equal(sms.calls.length, 3);

  sms.advance(hour - 3 * minute);
  assert.equal((await sms.sendAlertSms(alert("fourth"))).status, "pending");
});

test("blocks the thirty-first SMS until a rolling day has passed", async () => {
  const sms = setup(undefined, {
    ALERT_RECIPIENTS: `${recipient},+12025550124,+12025550125`,
  });

  for (let index = 0; index < 10; index++) {
    assert.equal((await sms.sendAlertSms(alert(String(index)))).status, "pending");
    sms.advance(hour);
  }

  assert.equal((await sms.sendAlertSms(alert("day-limit"))).status, "rate_limited");
  assert.equal(sms.calls.length, 10);

  sms.advance(14 * hour);
  assert.equal((await sms.sendAlertSms(alert("day-limit"))).status, "pending");
});

test("reserves the recipient cooldown before awaiting TextBee", async () => {
  let complete;
  const sms = setup(() => new Promise(resolve => { complete = resolve; }));

  const pending = sms.sendAlertSms(alert());
  assert.equal((await sms.sendAlertSms(alert("second"))).status, "rate_limited");
  assert.equal((await sms.sendAlertSms(alert())).status, "duplicate");
  assert.equal(sms.calls.length, 1);

  complete(accepted());
  assert.equal((await pending).status, "pending");
});

test("returns no_device when the API key or device ID is missing", async () => {
  for (const name of ["TEXTBEE_API_KEY", "TEXTBEE_DEVICE_ID"]) {
    const sms = setup(undefined, { [name]: "" });
    assert.equal((await sms.sendAlertSms(alert())).status, "no_device");
    assert.equal(sms.calls.length, 0);
  }
});

test("rejects recipient lists with invalid numbers or more than three entries", async () => {
  const invalidLists = [
    "",
    "0820000000",
    "+12025550123,+12025550124,+12025550125,+12025550126",
  ];

  for (const recipients of invalidLists) {
    const sms = setup(undefined, { ALERT_RECIPIENTS: recipients });
    assert.equal((await sms.sendAlertSms(alert())).status, "failed");
    assert.equal(sms.calls.length, 0);
  }
});

test("returns failed when TextBee responds with HTTP 401 or 500", async () => {
  for (const status of [401, 500]) {
    const sms = setup(async () => new Response(null, { status }));
    assert.equal((await sms.sendAlertSms(alert())).status, "failed");
    assert.equal(sms.calls.length, 1);
  }
});

test("returns timeout at the 10-second deadline even if fetcher stays pending", async t => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", ms => {
    assert.equal(ms, 10_000);
    return controller.signal;
  });

  const sms = setup(() => new Promise(() => {}));
  const pending = sms.sendAlertSms(alert());
  assert.equal(sms.calls[0].options?.signal, controller.signal);

  controller.abort(new DOMException("Test deadline", "TimeoutError"));
  assert.equal((await pending).status, "timeout");
  assert.equal((await sms.sendAlertSms(alert())).status, "duplicate");
});

test("looks up the stored batch and reports sent or delivered only after completion", async () => {
  let batch = { status: "processing", deliveredCount: 0 };
  const sms = setup(async (_url, options) => (
    options?.method === "POST" ? accepted() : Response.json({ data: { batch } })
  ));

  assert.equal((await sms.getAlertSmsStatus("first")).status, "unknown");

  await sms.sendAlertSms(alert());
  assert.equal((await sms.getAlertSmsStatus("first")).status, "pending");
  assert.equal(
    sms.calls[1].url,
    "https://example.test/api/v1/gateway/devices/test-device/sms-batch/test-batch",
  );

  batch = { status: "partial_success", deliveredCount: 0 };
  assert.equal((await sms.getAlertSmsStatus("first")).status, "partial_success");

  batch = { status: "completed", deliveredCount: 0 };
  assert.equal((await sms.getAlertSmsStatus("first")).status, "sent");

  batch = { status: "completed", deliveredCount: 1 };
  assert.equal((await sms.getAlertSmsStatus("first")).status, "delivered");
});
