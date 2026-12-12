(() => {
  const entries = new Map();
  const nodes = new WeakMap();
  const listeners = new Set();
  const selectors = window.ZALO_SELECTORS;
  const pending = {level:"PENDING",signals:[],missing:[],quotes:[],waitMs:0};
  const panel = (view,action) => chrome.runtime.sendMessage({type:"LINK_PANEL",view,action});
  const current = entry => entries.get(entry.id) === entry && entry.node?.isConnected !== false;

  function targetUrl(anchor) {
    let raw = anchor.getAttribute("href") || anchor.dataset.url || anchor.dataset.href;
    if (!raw && anchor.matches("a.text-is-link")) {
      raw = anchor.textContent.trim();
      if (!/^https?:\/\/\S+$/i.test(raw) || /…|\.\.\.$/.test(raw)) return null;
    }
    const url = URL.parse(raw);
    return url && /^https?:$/.test(url.protocol) ? url.href : null;
  }

  function paint(entry) {
    if (!entry.node || !current(entry)) return;
    entry.node.querySelectorAll(".antiscam-link,.antiscam-link-summary").forEach(n=>n.remove());
    const anchors = new Map();
    for (const anchor of entry.node.querySelectorAll(selectors.link)) {
      anchors.set(targetUrl(anchor),anchor);
    }
    for (const [url,view] of entry.views) {
      const anchor = anchors.get(url);
      const clipped = anchor?.closest(".overflow-hidden");
      const after = clipped && entry.node.contains(clipped) && clipped!==entry.node ? clipped : anchor;
      window.linkWarning.badge(entry.node,after,view,()=>panel(view,"details"),entry.urls.length>1);
    }
    const count = [...entry.views.values()].filter(v=>v.level==="RED").length;
    if (count && entry.urls.length > 1) {
      const summary = document.createElement("strong");
      summary.className = "antiscam-link-summary";
      summary.textContent = "⚠ "+count+"/"+entry.urls.length+" đường link có dấu hiệu nguy hiểm";
      summary.style.cssText = "display:block;color:#af2020";
      entry.node.append(summary);
    }
  }

  function update(entry,url,view) {
    entry.views.set(url,view);
    for (const notify of listeners) notify(entry,url,view);
  }

  function scan(entry) {
    clearTimeout(entry.timer);
    entry.timer = null;
    const revision = entry.revision;
    for (let i=0; i<entry.urls.length; i+=6) {
      const urls = entry.urls.slice(i,i+6);
      const input = {urls,text:entry.text,before:entry.before,after:[...entry.after],
        senderKnown:!!entry.sender,multiple:entry.urls.length>1};
      const task = (async () => {
        const data = await chrome.runtime.sendMessage({type:"ANALYZE_LINKS",input}).catch(()=>null);
        // A detached message can be remounted after this response arrives.
        if (entries.get(entry.id) !== entry || entry.revision !== revision) return;
        for (const [index,url] of urls.entries()) {
          const row = data?.links?.[index];
          const domain = new URL(url).hostname;
          if (row?.url !== url || !["GREEN","RED","UNKNOWN","YELLOW"].includes(row.level) ||
              ![row.signals,row.missing,row.quotes].every(a=>Array.isArray(a) && a.every(s=>typeof s==="string"))) {
            update(entry,url,{...pending,domain,level:"UNKNOWN",missing:["backend"],waitMs:10000});
          } else {
            const {level,signals,quotes,missing,requestId} = row;
            update(entry,url,{domain,level,signals,quotes,missing,requestId,
              waitMs:level==="RED" || level==="UNKNOWN" ? 10000 : 0});
          }
        }
        paint(entry);
      })();
      for (const url of urls) entry.tasks.set(url,task);
    }
  }

  function detach(entry) {
    entry.node?.querySelectorAll(".antiscam-link,.antiscam-link-summary").forEach(n=>n.remove());
    if (entry.node) nodes.delete(entry.node);
    for (const notify of listeners) notify(entry,null,null);
  }

  function discard(entry) {
    clearTimeout(entry.timer);
    detach(entry);
    entries.delete(entry.id);
  }

  function observe(item) {
    const old = entries.get(item.id);
    if (old && old.text===item.text && old.sender===item.sender && old.chat===item.chat &&
        JSON.stringify(old.urls)===JSON.stringify(item.urls)) {
      if (old.node !== item.node) {
        detach(old);
        old.node = item.node;
        if (old.node) nodes.set(old.node,old);
        paint(old);
      }
      return old;
    }
    if (old) discard(old);
    const prior = item.sender ? [...entries.values()].filter(e=>current(e) && e.sender===item.sender && e.chat===item.chat) : [];
    const entry = {...item,before:prior.slice(-5).map(e=>e.text),after:[],views:new Map(),tasks:new Map(),revision:0};
    entries.set(item.id,entry);
    if (item.node) nodes.set(item.node,entry);
    if (!old && item.text) for (const e of prior.slice(-5)) {
      if (!e.urls.length || !current(e) || e.after.length>=5) continue;
      e.after.push(item.text);
      e.revision++;
      clearTimeout(e.timer);
      e.timer = setTimeout(()=>scan(e),2000);
      for (const url of e.urls) update(e,url,{...pending,domain:new URL(url).hostname});
      paint(e);
    }
    if (entry.urls.length) {
      for (const url of entry.urls) entry.views.set(url,{...pending,domain:new URL(url).hostname});
      paint(entry);
      scan(entry);
    }
    if (entries.size>100) {
      const first = entries.values().next().value;
      discard(first);
    }
    return entry;
  }

  function messageNode(node) {
    if (node?.matches?.(selectors.receivedText)) {
      return node.parentElement?.closest(selectors.messageItem) || node;
    }
    return node;
  }

  function capture(node,text) {
    // Keep previews and sender metadata on the wrapper when Zalo nests received text.
    node = messageNode(node);
    const container = node.closest(selectors.chatContainer);
    if (!container || node.closest(".me,[data-id^='div_SentMsg']")) return null;
    const urls = new Set([...node.querySelectorAll(selectors.link)].map(targetUrl).filter(Boolean));
    for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
      const url = URL.parse(match[0].replace(/[),.!?;]+$/,""));
      if (url) urls.add(url.href);
    }
    const sender = node.dataset;
    const frame = node.closest("[data-qid]") || node.querySelector?.("[data-qid]");
    const id = sender.messageId || sender.msgId || frame?.dataset.qid || node;
    const previous = nodes.get(node);
    if (previous && previous.id!==id) discard(previous);
    return observe({node,id,chat:container.dataset.chatId || container,
      sender:sender.senderId || sender.uid || null,urls:[...urls],text:text.slice(0,2000)});
  }

  async function resolve(entry,url) {
    if (!current(entry) || !entry.urls.includes(url)) return null;
    do {
      if (entry.timer) scan(entry);
      await entry.tasks.get(url);
      if (!current(entry)) return null;
    } while (entry.views.get(url)?.level==="PENDING");
    return entry.views.get(url);
  }

  function reset() {
    for (const e of entries.values()) discard(e);
  }
  window.linkContext = {observe,resolve,reset,capture,targetUrl,panel,
    entryFor:node=>nodes.get(messageNode(node.closest(selectors.messageItem))),
    onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
})();
