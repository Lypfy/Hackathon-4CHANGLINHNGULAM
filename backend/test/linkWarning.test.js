import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source = name => readFileSync(new URL("../../extension/"+name+".js",import.meta.url),"utf8");
test("cancel, countdown, text-only quotes and no auto open", () => {
  let now=0, tick, opens=0, cancelled=0;
  const nodes=[];
  function element(tag) {
    const node={tag,disabled:false,style:{},dataset:{},attachShadow:()=>element("root"),append(){},focus(){},remove(){},showModal(){}};
    nodes.push(node);
    return node;
  }
  const window={};
  vm.runInNewContext(source("content/linkWarning"),{window,document:{createElement:element,body:element("body")},
    performance:{now:()=>now},setInterval:f=>{tick=f},clearInterval(){}});
  for (const level of ["RED","UNKNOWN","YELLOW","PENDING"]) {
    const view={domain:"x.example",level,signals:[],quotes:["<img>"],missing:[],waitMs:level==="YELLOW"?0:10000};
    nodes.length=0;
    const close=window.linkWarning.show(view,{cancel:()=>cancelled++,proceed:()=>opens++});
    if(level==="PENDING") {
      nodes.find(n=>n.tag==="dialog").oncancel({preventDefault(){}});
      assert.equal(cancelled,1);
    } else {
      const next=nodes.find(n=>n.textContent?.startsWith("Tiếp tục"));
      if(level!=="YELLOW"){
        now+=9999; tick();
        assert.equal(next.disabled,true);
        now++; tick();
      }
      assert.equal(next.disabled,false);
      assert.equal(nodes.some(n=>n.tag==="img"),false);
      assert.equal(opens,0);
    }
    close();
  }
});
