import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {urlHashes, checkGoogle} from "../src/services/safeBrowsing.js";

test("Google canonical host/path expressions", () => {
  const hash = s => createHash("sha256").update(s).digest("hex");
  const hashes = urlHashes("https://A.b.example/dir//%2525?q=1#ignore").map(b => b.toString("hex"));
  assert.ok(hashes.includes(hash("a.b.example/dir/%25?q=1")));
  assert.ok(hashes.includes(hash("b.example/dir/")));
  assert.deepEqual(urlHashes("http://3279880203/"), urlHashes("http://195.127.0.11/"));
});

test("compare full hashes, cache misses, hide URL and handle failure", async t => {
  process.env.SAFE_BROWSING_API_KEY = "fake";
  const signal = AbortSignal.timeout(3000);
  let url = "https://one.example/private-token";
  const fetch = t.mock.method(globalThis, "fetch", request => {
    assert.ok(!String(request).includes("private-token"));
    const hash = urlHashes(url)[0];
    if (url.includes("one")) hash[31] ^= 1;
    return Response.json({cacheDuration:"30s",fullHashes:[{fullHash:hash.toString("base64"),
      fullHashDetails:[{threatType:"SOCIAL_ENGINEERING"}]}]});
  });
  assert.equal(await checkGoogle(url,signal), "clear");
  assert.equal(await checkGoogle(url,signal), "clear");
  assert.equal(fetch.mock.callCount(), 1);
  url = "https://two.example/";
  assert.equal(await checkGoogle(url,signal), "hit");
  fetch.mock.mockImplementation(() => { throw Error("timeout"); });
  assert.equal(await checkGoogle("https://three.example/",signal), "error");
  const now = Date.now();
  t.mock.method(Date, "now", ()=>now+31000);
  assert.equal(await checkGoogle(url,signal), "error");
  fetch.mock.mockImplementation(()=>Response.json({cacheDuration:"1s",fullHashes:[
    {fullHash:urlHashes(url)[0].toString("base64"),fullHashDetails:[{}]}
  ]}));
  assert.equal(await checkGoogle(url,signal), "error");
});
