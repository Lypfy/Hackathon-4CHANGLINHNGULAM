import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";

import { createApp } from "../src/app.js";

let server;
let baseUrl;

before(async () => {
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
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
    assert.equal(typeof (await response.json()).detail, "string");
  }
});
