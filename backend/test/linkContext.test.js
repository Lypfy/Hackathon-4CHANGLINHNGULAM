import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source = name => readFileSync(new URL("../../extension/"+name+".js",import.meta.url),"utf8");
test("Zalo text-is-link uses its full URL only if no destination was supplied", () => {
  const window={};
  vm.runInNewContext(source("content/linkContext"),{window,URL});
  const {targetUrl}=window.linkContext;
  const anchor={matches:s=>s==="a.text-is-link",dataset:{},getAttribute:()=>null,textContent:" https://bank.example/login "};
  assert.equal(targetUrl(anchor),"https://bank.example/login");
  anchor.dataset.url="https://other.example/";
  assert.equal(targetUrl(anchor),"https://other.example/");
  anchor.getAttribute=()=>"https://actual.example/";
  assert.equal(targetUrl(anchor),"https://actual.example/");
  anchor.getAttribute=()=>"mailto:user@example.com";
  assert.equal(targetUrl(anchor),null);
  delete anchor.dataset.url;
  anchor.getAttribute=()=>null;
  anchor.textContent="https://bank.example/…";
  assert.equal(targetUrl(anchor),null);
});

test("DOM replacement shares pending and finished scans but edits and chat changes rescan",async()=>{
  const window={ZALO_SELECTORS:{link:"a"}}, calls=[];
  const chrome={runtime:{sendMessage:async ({input})=>{
    calls.push(input);
    return {links:input.urls.map(url=>({url,level:"UNKNOWN",signals:[],missing:["backend"],quotes:[]}))};
  }}};
  window.linkWarning={badge:(node,after,view)=>node.label=view.level};
  vm.runInNewContext(source("content/linkContext"),{window,chrome,URL,clearTimeout});
  const ctx=window.linkContext;
  const url="https://www.google.com/";
  const item={id:"same",sender:null,chat:"one",text:"Tài liệu",urls:[url]};
  function render() {
    const node={isConnected:true,querySelectorAll:()=>[]};
    return ctx.observe({...item,node});
  }
  const first=render();
  first.node.isConnected=false;
  const second=render();
  await ctx.resolve(second,url);
  assert.equal(second.node.label,"UNKNOWN");
  const third=render();
  assert.equal(third.node.label,"UNKNOWN");
  assert.equal(calls.length,1);
  item.text="Nhập OTP";
  await ctx.resolve(render(),url);
  item.chat="two";
  await ctx.resolve(render(),url);
  assert.equal(calls.length,3);
});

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

test("link context follows the latest ten incoming IDs and isolates historical clicks", async () => {
  const calls=[],window={},url="https://a.example/";
  const chrome={runtime:{sendMessage:async ({input})=>{
    calls.push(input);
    return {links:[{url,level:"GREEN",signals:[],quotes:[],missing:[]}]};
  }}};
  vm.runInNewContext(source("content/linkContext"),{window,chrome,URL,setTimeout,clearTimeout});
  const ctx=window.linkContext;
  const add=(id,urls=[])=>ctx.observe({id,chat:"room",sender:"a",text:String(id),urls});
  ctx.setWindow([1,2,3,4,5,6,7,8,9,10]);
  for(let i=1;i<=5;i++) add(i);
  const entry=add(6,[url]);
  for(let i=7;i<=10;i++) add(i);
  ctx.setWindow([2,3,4,5,6,7,8,9,10,11]);
  add(11);
  await ctx.resolve(entry,url);
  assert.deepEqual([...calls.at(-1).before],["2","3","4","5"]);
  assert.deepEqual([...calls.at(-1).after],["7","8","9","10","11"]);
  await ctx.resolve(add(0,[url]),url);
  assert.equal(calls.at(-1).before.length+calls.at(-1).after.length,0);
  assert.equal(entry.timer,null);
  ctx.reset();
});

test("returning to a chat reuses only fresh results for the same link and context",async()=>{
  let now=0, calls=0, online=true;
  const window={}, url="https://bank.example/";
  const chrome={runtime:{sendMessage:async ({input})=>{
    calls++;
    return online ? {links:[{url:input.urls[0],level:"RED",missing:[],signals:["URL_BLACKLIST"],quotes:[]}]} : null;
  }}};
  vm.runInNewContext(source("content/linkContext"),{window,chrome,URL,Date:{now:()=>now},setTimeout,clearTimeout});
  const ctx=window.linkContext;
  async function open(chat,after="OTP") {
    ctx.reset();
    ctx.setWindow(["link","next"]);
    const entry=ctx.observe({chat,id:"link",text:url,urls:[url],sender:"a"});
    ctx.observe({chat,id:"next",text:after,urls:[],sender:"a"});
    return (await ctx.resolve(entry,url)).level;
  }
  assert.equal(await open("A"),"RED");
  online=false;
  assert.equal(await open("B"),"UNKNOWN");
  assert.equal(await open("A"),"RED");
  assert.equal(calls,2);
  assert.equal(await open("A","changed"),"UNKNOWN");
  online=true;
  assert.equal(await open("A","changed"),"RED");
  now=301000;
  online=false;
  assert.equal(await open("A"),"UNKNOWN");
});
