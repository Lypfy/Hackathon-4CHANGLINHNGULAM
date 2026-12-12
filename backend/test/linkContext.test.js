import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source = name => readFileSync(new URL("../../extension/"+name+".js",import.meta.url),"utf8");
test("same sender 5+5, debounce, flush, reset and split seven URLs",async () => {
  const calls=[],window={ZALO_SELECTORS:{chatContainer:"chat",link:"a"}};
  let timer;
  const chrome={runtime:{sendMessage:async ({input})=>{
    calls.push(input);
    return {links:input.urls.map(url=>({url,level:"GREEN",signals:[],missing:[],quotes:[]}))};
  }}};
  vm.runInNewContext(source("content/linkContext"),{window,chrome,URL,setTimeout:(f,ms)=>{
    assert.equal(ms,2000); timer=f;return 1;
  },clearTimeout:()=>timer=null});
  const ctx=window.linkContext;
  const add=(id,sender="a",urls=[])=>ctx.observe({chat:"room",id,text:String(id),urls,sender});
  for(let i=1;i<=6;i++) add(i);
  add(7,"b");
  const url="https://a.example/";
  const entry=add(8,"a",[url]);
  assert.deepEqual([...calls[0].before],["2","3","4","5","6"]);
  for(let i=9;i<=14;i++) add(i);
  assert.equal(calls.length,1);
  await ctx.resolve(entry,url);
  assert.equal(timer,null);
  assert.deepEqual([...calls[1].after],["9","10","11","12","13"]);
  ctx.reset();
  const many=add(1,null,Array.from({length:7},(_,i)=>url+i));
  assert.equal((await ctx.resolve(many,url+6)).level,"GREEN");
  assert.equal(calls.length,4);
  assert.equal(calls[2].before.length,0);
  ctx.reset();
  assert.equal(await ctx.resolve(many,url+6),null);
  let removed=0;
  const container={dataset:{}};
  const node={dataset:{senderId:"a",messageId:"m"},closest:s=>s?.includes(".me")?null:container,
    querySelectorAll:()=>[{remove(){removed++}}]};
  window.ZALO_SELECTORS={chatContainer:"chat",link:"a"};
  const prior=ctx.observe({chat:"x",node,id:"m",sender:"a",text:"a",urls:[]});
  node.dataset.messageId="m2";
  node.querySelectorAll=s=>s.includes("antiscam")?[{remove(){removed++}}]:[];
  const next=ctx.capture(node,"b");
  assert.equal(removed,1);
  assert.notEqual(next.chat,"same display name");
  assert.notEqual(prior,next);
});
