import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeLinks } from "../src/services/linkAnalysis.js";
import { analyzeUrl } from "../src/services/urlAnalyzer.js";

test("200 local Zalo scenarios with simulated data providers",async()=>{
  const cases = JSON.parse(readFileSync(new URL("./fixtures/zaloLinks.json",import.meta.url)));
  assert.equal(cases.length,200);
  assert.equal(new Set(cases.map(row=>row.id)).size,200);
  const brands=[{name:"TestBank",keywords:["testbank"],officialDomains:["testbank.example"]}];
  for (const {id,input,expected,truth,google,blocked,ai} of cases) {
    const rows=await analyzeLinks(input,AbortSignal.timeout(5000),{
      listBrands:async()=>brands,
      analyzeUrl:url=>analyzeUrl(url,{brands,blacklistDomains:blocked||[],rdapFetcher:async()=>null}),
      checkGoogle:async()=>google || "clear",
      analyzeLinkContext:async()=>{
        if(ai==="error") throw Error("offline");
        return ai || [];
      }
    });
    assert.deepEqual(rows.map(r=>r.level),expected,id);
    assert.equal(truth.length,rows.length);
    for(const row of rows) assert.equal(row.waitMs,["RED","UNKNOWN"].includes(row.level)?10000:0);
  }
});
