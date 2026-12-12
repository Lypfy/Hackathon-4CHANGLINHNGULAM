import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createDeepAnalysisRouter } from "../src/routes/deepAnalysis.js";
import { analyzeLinks } from "../src/services/linkAnalysis.js";

const urls = ["a","b","c","d"].map(n => "https://"+n+".example/?secret=123456");
const input = {urls,before:[],text:"Nhập OTP 123456 tại "+urls[3],after:[],senderKnown:true};
const deps = {
  listBrands: async () => [{keywords:["bank"],officialDomains:["bank.example"]}],
  checkGoogle: async () => "clear",
  analyzeUrl: async () => ({reasons:[]}),
  analyzeLinkContext: async data => {
    assert.ok(!JSON.stringify(data).includes("123456"));
    return [{index:0,signal:"OTP_REQUEST",quote:"bịa"}];
  }
};

test("per-link auth, masking, scope, request ids and size", async t => {
  const app = express();
  app.use(createDeepAnalysisRouter({...deps,apiKey:"test"}));
  const server = app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await new Promise(r=>server.once("listening",r));
  const post = (data,key="test") => fetch("http://127.0.0.1:"+server.address().port+"/analyze-links", {
    method:"POST",headers:{"X-Api-Key":key,"Content-Type":"application/json"},body:JSON.stringify(data)});
  assert.equal((await post(input,"wrong")).status,401);
  assert.equal((await post({...input,before:Array(6).fill("a")})).status,400);
  const {links} = await (await post(input)).json();
  assert.deepEqual(links.map(l=>l.level),["GREEN","GREEN","GREEN","RED"]);
  assert.equal(new Set(links.map(l=>l.requestId)).size,4);
  assert.deepEqual(links[0].quotes,[]);
  assert.ok(!links[3].quotes.join("").includes("123456"));
});

test("negation, lost services and fabricated quotes",async () => {
  const run = async (text,extra={}) => (await analyzeLinks({...input,text,urls:[urls[0]]},AbortSignal.timeout(5000),{...deps,...extra}))[0];
  assert.equal((await run("Đừng gửi OTP")).level,"GREEN");
  assert.equal((await run("Nhập OTP")).level,"RED");
  assert.equal((await run("Tài liệu",{checkGoogle:async()=>"error"})).level,"YELLOW");
  assert.equal((await run("Tài liệu",{checkGoogle:async()=>"error",analyzeLinkContext:async()=>{throw Error()}})).level,"UNKNOWN");
});
