import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

// Run the actual content script with controlled image load events and runtime replies.
function createHarness({ linkCapture } = {}) {
  class Element {
    constructor() {
      this.children = [];
      this.style = {};
      this.events = {};
      this.className = "";
      this.text = "";
      this.isConnected = true;
      this.complete = true;
      this.naturalWidth = 1200;
      this.naturalHeight = 1800;
      this.src = "https://example.org/qr.png";
      this.offsetHeight = 220;
    }
    get classList() { return { contains: name => this.className.split(" ").includes(name) }; }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(" "); }
    set textContent(value) { this.text = value; }
    setAttribute() {}
    getAttribute() { return null; }
    removeAttribute() {}
    matches(selector) { return selector.includes("div_ReceivedMsg_Text"); }
    querySelector() { return null; }
    cloneNode() { const copy = new Element(); copy.text = this.text; return copy; }
    addEventListener(name, fn) { (this.events[name] ??= []).push(fn); }
    removeEventListener() {}
    dispatch(name) { for (const fn of this.events[name] ?? []) fn({ preventDefault() {}, stopPropagation() {} }); }
    append(...items) { items.forEach(item => this.appendChild(item)); }
    appendChild(child) { child.parentElement = this; this.children.push(child); }
    replaceChildren() { for (const child of [...this.children]) child.remove(); this.text = ""; }
    remove() {
      this.isConnected = false;
      if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this);
    }
    closest() { return null; }
    querySelectorAll() { return this.children.filter(child => child.className === "antiscam-img-bar"); }
    getBoundingClientRect() { return this.rect ?? { top: 50, bottom: 300, left: 20, right: 200 }; }
  }

  const body = new Element();
  const requests = [];
  const timers = [];
  const captures = [];
  const scrollListeners = new Set();
  let observerCallback;
  const sample = readFileSync(new URL("../../samples/qr-url.png", import.meta.url));
  const context = vm.createContext({
    Element, HTMLImageElement: Element,
    getComputedStyle: () => ({ position: "relative" }),
    setTimeout: fn => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    MutationObserver: class {
      constructor(callback) { observerCallback = callback; }
      observe() {}
      disconnect() {}
    },
    window: {
      ...(linkCapture ? {linkContext:{capture:linkCapture}} : {}),
      innerWidth: 1000, innerHeight: 800,
      addEventListener(name, listener) { if (name === "scroll") scrollListeners.add(listener); },
      removeEventListener(name, listener) { if (name === "scroll") scrollListeners.delete(listener); },
    },
    document: {
      body, readyState: "loading", addEventListener() {}, removeEventListener() {},
      querySelectorAll() { return []; },
      querySelector() { return { textContent: "Current chat" }; },
      createElement(tag) {
        const element = new Element();
        if (tag === "canvas") {
          element.getContext = () => ({ fillRect() {}, drawImage() {}, fillStyle: "" });
          element.toDataURL = mime => {
            captures.push({ mime, width: element.width, height: element.height });
            return "data:image/png;base64," + sample.toString("base64");
          };
        }
        return element;
      },
    },
    chrome: {
      runtime: { id: "test", sendMessage(message, callback) { requests.push({ message, callback }); } },
      storage: { local: { get() {} }, onChanged: { addListener() {} } },
    },
  });
  vm.runInContext(readFileSync(new URL("../../extension/content/autowatchShared.js", import.meta.url), "utf8"), context);
  const source = readFileSync(new URL("../../extension/content/zaloAutowatch.js", import.meta.url), "utf8");
  vm.runInContext(source.replace(/\}\)\(\);\s*$/, `
    autowatchEnabled = true;
    autoScanImagesEnabled = true;
    globalThis.audit = {
      inspectSingleImage, closeQrBubble, startObserver, showQrBubble, enqueueMessage, flushBatch,
      disableImages() { autoScanImagesEnabled = false; refreshImagesForModeChange(); }
    };
  })();`), context);
  const img = new Element();
  const parent = new Element();
  parent.appendChild(img);
  return {
    ...context.audit, img, body, requests, captures,
    makeMessage(text) { const node = new Element(); node.textContent = text; return node; },
    scroll() { for (const listener of [...scrollListeners]) listener(); },
    insertMessageBatch() {
      const nodes = Array.from({ length: 4 }, () => {
        const node = new Element();
        node.matches = () => true;
        node.closest = () => node;
        node.querySelectorAll = () => [];
        node.querySelector = () => null;
        return node;
      });
      // The message is recognized, but has no text, as with photo wrappers.
      for (const node of nodes) {
        node.matches = selector => selector.includes("div_ReceivedMsg") && !selector.includes("div_ReceivedMsg_Text");
      }
      observerCallback([{ type: "childList", addedNodes: nodes }]);
    },
    flushTimers() { while (timers.length) timers.shift()(); },
    analysisRequests() { return requests.filter(request => request.message.type === "AUTOWATCH_ANALYZE_IMAGE"); },
  };
}

const result = {
  level: "GREEN",
  qr: { found: true, valid: true, bank: "Vietcombank", accountFull: "1049840057" },
};

test("a message containing a link is analyzed as complete text while link inspection remains enabled", () => {
  const captures = [];
  const h = createHarness({linkCapture(node,text) {
    captures.push(text);
    return {urls:["https://vietcombank-xacminh.example"]};
  }});
  const text = "Anh bên ngân hàng đây em. Tài khoản em đang gặp vấn đề. Còn 5 phút nữa thôi. https://vietcombank-xacminh.example Làm theo hướng dẫn giúp anh nhé.";
  const node = h.makeMessage(text);
  h.enqueueMessage(node);
  h.flushBatch();
  const request = h.requests.find(r => r.message.type === "AUTOWATCH_ANALYZE");
  assert.ok(request, "URL presence must not bypass the full-message pipeline");
  assert.equal(request.message.text,text);
  assert.equal(captures[0],text);
  request.callback({ok:true,result:{level:"RED",reasons:[{message:"Mạo danh và đường link đáng ngờ"}]}});
  assert.equal(node.style.backgroundColor,"#fef2f2");
  assert.match(node.textContent,/Xem giải thích/);
  h.enqueueMessage(node);
  assert.equal(h.requests.filter(r=>r.message.type==="AUTOWATCH_ANALYZE").length,1);
});

test("automatic images wait for load, preserve PNG detail and show bubble without a click", () => {
  const h = createHarness();
  h.img.complete = false;
  h.inspectSingleImage(h.img);
  assert.equal(h.analysisRequests().length, 0);
  h.img.complete = true;
  h.img.dispatch("load");
  assert.equal(h.analysisRequests().length, 1);
  assert.match(h.body.textContent, /Đang quét ảnh/);
  assert.deepEqual(h.captures[0], { mime: "image/png", width: 1200, height: 1800 });
  h.analysisRequests()[0].callback({ ok: true, result });
  assert.match(h.body.textContent, /Vietcombank/);
  assert.match(h.body.textContent, /1049840057/);
  h.inspectSingleImage(h.img);
  assert.equal(h.analysisRequests().length, 1);
});

test("a changed image source is rescanned and stale replies cannot update the new image", () => {
  const h = createHarness();
  h.inspectSingleImage(h.img);
  h.img.complete = false;
  h.img.src = "https://example.org/new-qr.png";
  h.inspectSingleImage(h.img, true);
  assert.equal(h.analysisRequests().length, 1);
  h.img.complete = true;
  h.img.dispatch("load");
  h.analysisRequests()[0].callback({ ok: true, result });
  assert.doesNotMatch(h.body.textContent, /1049840057/);
  h.flushTimers();
  assert.equal(h.analysisRequests().length, 2);
  h.analysisRequests()[1].callback({ ok: true, result });
  assert.match(h.body.textContent, /1049840057/);
});

test("no QR, failure, dismissal and disabling scanning keep correct bubble states", () => {
  for (const response of [
    { ok: true, result: { level: "YELLOW", qr: null } },
    { ok: false },
  ]) {
    const h = createHarness();
    h.inspectSingleImage(h.img);
    h.analysisRequests()[0].callback(response);
    assert.match(h.body.textContent, response.ok ? /Kết quả phân tích ảnh/ : /chưa thành công/);
  }
  for (const action of ["closeQrBubble", "disableImages"]) {
    const h = createHarness();
    h.inspectSingleImage(h.img);
    h[action]();
    h.analysisRequests()[0].callback({ ok: true, result });
    assert.equal(h.body.children.length, 0);
  }
});

test("non-QR images show content analysis and can reopen their result at every risk level", () => {
  for (const level of ["GREEN", "YELLOW", "RED"]) {
    const h = createHarness();
    h.inspectSingleImage(h.img);
    h.analysisRequests()[0].callback({ ok: true, result: {
      level, qr: { found: false },
      headline: "Nội dung ảnh đã được kiểm tra",
      reasons: [{ title: "Yêu cầu cung cấp OTP", evidence: "Gửi mã xác thực" }],
      advice: ["Không chia sẻ mã xác thực"],
      scenario: { name: "Giả mạo hỗ trợ" },
    } });
    assert.match(h.body.textContent, /Kết quả phân tích ảnh/);
    assert.doesNotMatch(h.body.textContent, /Thông tin mã QR|Hãy thử ảnh rõ hơn/);
    assert.match(h.body.textContent, /Nội dung ảnh đã được kiểm tra/);
    assert.match(h.body.textContent, /Yêu cầu cung cấp OTP/);
    assert.match(h.body.textContent, /Gửi mã xác thực/);
    assert.match(h.body.textContent, /Không chia sẻ mã xác thực/);
    assert.match(h.body.textContent, /Giả mạo hỗ trợ/);
    h.closeQrBubble();
    const bar = h.img.parentElement.children.find(child => child.className === "antiscam-img-bar");
    const button = bar.children.find(child => child.textContent === "Kết quả phân tích ảnh");
    assert.ok(button);
    button.dispatch("click");
    assert.match(h.body.textContent, /Kết quả phân tích ảnh/);
    assert.match(h.body.textContent, /Không chia sẻ mã xác thực/);
  }
});

test("QR images retain their own heading and QR details", () => {
  const h = createHarness();
  h.inspectSingleImage(h.img);
  h.analysisRequests()[0].callback({ ok: true, result });
  assert.match(h.body.textContent, /Thông tin mã QR/);
  assert.match(h.body.textContent, /Vietcombank/);
  assert.doesNotMatch(h.body.textContent, /Kết quả phân tích ảnh/);
  assert.match(h.body.textContent, /Tài khoản ngân hàng/);
});

test("an automatically captured QR image decodes through the real backend pipeline into the bubble", async () => {
  const { runAnalysis } = await import("../src/services/orchestrator.js");
  const h = createHarness();
  h.inspectSingleImage(h.img);
  const request = h.analysisRequests()[0];
  const result = await runAnalysis({ source: "autowatch", imageBase64: request.message.imageBase64 }, {
    readText: async () => "",
    listScenarios: async () => [],
    listTextRules: async () => [{ id: "test", phrases: ["OTP"], message: "OTP" }],
    retrieve: async () => [],
    analyzeWithAi: async () => ({ level: "GREEN", extracted: {}, usedDocIds: [] }),
    checkBlacklist: async () => [],
    analyzeUrl: async url => ({ url, domain: "example.com", ageDays: null, reasons: [] }),
  });
  assert.equal(result.coverage.qr, "ok");
  assert.equal(result.qr.url, "https://example.com/verify");
  request.callback({ ok: true, result });
  assert.match(h.body.textContent, /https:\/\/example.com\/verify/);
  assert.match(h.body.textContent, /Loại mã QR:.*Đường link/);
  assert.match(h.body.textContent, /Khuyến nghị/);
  assert.doesNotMatch(h.body.textContent, /Kịch bản|Nhận định|Lý do|Tuổi tên miền/);
});

test("background image conversion preserves QR resolution and uses PNG within the size limit", async () => {
  let dimensions;
  let format;
  const content = new Uint8Array([1, 2, 3]);
  class Canvas {
    constructor(width, height) { dimensions = { width, height }; }
    getContext() { return { fillRect() {}, drawImage() {} }; }
    async convertToBlob(options) { format = options.type; return new Blob([content], { type: format }); }
  }
  const listener = { addListener() {} };
  const context = vm.createContext({
    importScripts() {}, Blob, Uint8Array, btoa,
    antiScamApi: { maxImageBytes: 5 * 1024 * 1024 },
    chrome: { runtime: { onInstalled: listener, onMessage: listener }, contextMenus: { onClicked: listener } },
    createImageBitmap: async () => ({ width: 2000, height: 2000, close() {} }),
    OffscreenCanvas: Canvas,
    blob: new Blob([content], { type: "image/webp" }),
  });
  vm.runInContext(readFileSync(new URL("../../extension/background.js", import.meta.url), "utf8"), context);
  const uri = await vm.runInContext('normalizeImageBlob(blob, "image/webp")', context);
  assert.deepEqual(dimensions, { width: 2000, height: 2000 });
  assert.equal(format, "image/png");
  assert.match(uri, /^data:image\/png;base64,/);
});

test("QR bubble shows the backend risk level with matching color", () => {
  for (const [level, text, border] of [
    ["RED", "Nguy hiểm", "#dc2626"],
    ["YELLOW", "Đáng ngờ", "#d97706"],
    ["GREEN", "An toàn", "#16a34a"],
    ["UNKNOWN", "Đáng ngờ", "#d97706"],
  ]) {
    const h = createHarness();
    h.inspectSingleImage(h.img);
    assert.ok(!h.body.children[0].children.some(child => child.className === "antiscam-qr-status"));
    h.analysisRequests()[0].callback({ ok: true, result: { ...result, level } });
    const bubble = h.body.children[0];
    const badge = bubble.children.find(child => child.className === "antiscam-qr-status");
    assert.equal(badge.textContent, text);
    assert.equal(bubble.style.borderColor, border);
    if (level === "GREEN") assert.match(bubble.textContent, /Khuyến nghị/);
  }
});

test("scrolling out during scanning keeps the bubble visible until closed", () => {
  const h = createHarness();
  h.inspectSingleImage(h.img);
  h.img.rect = { top: -400, bottom: -100, left: 20, right: 200 };
  h.scroll();
  assert.equal(h.body.children.length, 1);
  assert.equal(h.body.children[0].style.display, "block");
  h.analysisRequests()[0].callback({ ok: true, result });
  assert.match(h.body.textContent, /1049840057/);
  assert.equal(h.body.children[0].style.display, "block");
  h.img.rect = { top: 50, bottom: 300, left: 20, right: 200 };
  h.scroll();
  assert.equal(h.body.children[0].style.display, "block");
});

test("background scans and detached images do not close the result being read", () => {
  const h = createHarness();
  h.inspectSingleImage(h.img);
  h.analysisRequests()[0].callback({ ok:true, result });
  const bubble = h.body.children[0];
  const top = bubble.style.top;
  const otherImage = Object.create(h.img);
  h.showQrBubble(otherImage, {level:"GREEN",qr:{found:true,url:"https://example.org/other"}}, {automatic:true});
  assert.equal(h.body.children.length,2);
  assert.match(h.body.textContent,/https:\/\/example.org\/other/);
  assert.equal(h.body.children[0], bubble);
  assert.match(h.body.textContent,/1049840057/);
  h.img.isConnected = false;
  h.scroll();
  assert.equal(h.body.children[0], bubble);
  assert.equal(bubble.style.top,top);
  assert.equal(bubble.style.display,"block");
  h.closeQrBubble();
  assert.equal(h.body.children.length,0);
});

test("bank QR opens automatically alongside another result and closing affects only its own image", () => {
  const h = createHarness();
  h.showQrBubble(h.img, {level:"YELLOW",qr:{found:true,url:"https://example.org/link"}});
  const first = h.body.children[0];
  const bankImage = Object.create(h.img);
  bankImage.src = "https://example.org/bank.png";
  const pending = h.showQrBubble(bankImage,null,{automatic:true});
  assert.equal(h.body.children.length,2);
  assert.ok(pending.isConnected);
  h.showQrBubble(bankImage,result,{automatic:true});
  assert.equal(h.body.children.length,2);
  assert.equal(h.body.children[0],first);
  assert.match(h.body.textContent,/Vietcombank/);
  const bankBubble = h.body.children[1];
  bankBubble.children[0].children.find(child=>child.textContent==="Đóng").dispatch("click");
  assert.equal(h.body.children.length,1);
  assert.equal(h.body.children[0],first);
  h.showQrBubble(bankImage,result,{automatic:true});
  assert.equal(h.body.children.length,1);
  h.showQrBubble(bankImage,result);
  assert.equal(h.body.children.length,2);
  assert.match(h.body.textContent,/Vietcombank/);
});

test("inserting several photo wrappers in the same chat does not close a pending QR bubble", () => {
  const h = createHarness();
  h.startObserver();
  h.inspectSingleImage(h.img);
  h.insertMessageBatch();
  assert.ok(!h.requests.some(request => request.message.type === "AUTOWATCH_RESET"));
  assert.equal(h.body.children.length, 1);
  h.analysisRequests()[0].callback({ ok: true, result });
  assert.match(h.body.textContent, /1049840057/);
  assert.equal(h.body.children[0].style.display, "block");
});

test("incoming window ignores prepends, survives remounts and advances on append", () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL("../../extension/content/autowatchShared.js", import.meta.url),"utf8"),context);
  const recent = context.autowatchShared.createRecentWindow();
  const select = ids => [...recent(ids.map(id=>({id})),row=>row.id)].map(row=>row.id);
  assert.deepEqual(select([5,6]),[5,6]);
  assert.deepEqual(select([1,2,3,4,5,6]),[5,6]);
  assert.deepEqual(select([1,2,3]),[]);
  assert.deepEqual(select([4,5,6,7]),[5,6,7]);
  assert.deepEqual(select([4,5,6,8]),[5,6,8]); // Last message was removed.
  assert.deepEqual(select(Array.from({length:16},(_,i)=>i+1).filter(id=>id!==7)),[6,8,9,10,11,12,13,14,15,16]);
});
