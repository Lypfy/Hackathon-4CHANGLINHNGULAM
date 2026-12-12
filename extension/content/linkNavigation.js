(() => {
  function start(capture) {
    const ctx = window.linkContext;
    const accepted = new Map();
    let active;
    const keyFor = (entry,url) => entry.sender && typeof entry.chat === "string"
      ? JSON.stringify([entry.chat,entry.sender,url]) : null;
    const evidence = view => JSON.stringify([view.level,view.signals,view.quotes,view.missing]);

    function cancel() {
      active?.close?.();
      active = null;
    }

    const unsubscribe = ctx.onChange((entry,url,view) => {
      if (!view) {
        if (active?.entry === entry) cancel();
        return;
      }
      const key = keyFor(entry,url);
      if (view.level !== "PENDING" && accepted.get(key)?.proof !== evidence(view)) accepted.delete(key);
      if (active?.entry === entry && active.url === url && !active.waiting) {
        if (view.level === "PENDING") active.refresh();
      }
    });

    async function intercept(event) {
      if (!event.isTrusted || event.repeat || (event.type==="keydown" && event.key!=="Enter") ||
          (event.type==="auxclick" ? event.button!==1 : event.button>0)) return;
      const selectors = window.ZALO_SELECTORS;
      const anchor = event.target.closest?.(selectors.link);
      if (!anchor || event.target.closest(".antiscam-link")?.classList?.contains("antiscam-link")) return;
      const node = anchor.closest(selectors.messageItem);
      if (!node || (selectors.chatContainer && (!node.closest(selectors.chatContainer) ||
          node.closest(".me,[data-id^='div_SentMsg']")))) return;
      const target = () => ctx.targetUrl(anchor) || ctx.targetUrl(anchor.querySelector?.("a[href]") || anchor);
      const url = target();
      if (!url && anchor.tagName === "A" && !anchor.matches("a.text-is-link")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
      const entry = capture ? capture(node) : ctx.entryFor(anchor);
      if (!entry) return;
      if (!url) {
        const view = {level:"UNKNOWN",domain:"Địa chỉ bị ẩn",missing:["target"],signals:[],quotes:[],waitMs:10000};
        active = {entry,url,close:window.linkWarning.show(view,{
          cancel, family(){ cancel(); ctx.panel(view,"family"); }
        })};
        return;
      }
      const key = keyFor(entry,url);
      const background = event.ctrlKey || event.metaKey || event.button===1;
      const newTab = background || anchor.target==="_blank" || anchor.tagName!=="A" || !anchor.getAttribute("href");
      const valid = () => active === request && anchor.isConnected && target()===url && ctx.entryFor(anchor)===entry;
      const actions = {cancel};
      const request = {entry,url,refresh};
      active = request;
      function open() {
        if (!valid()) return cancel();
        cancel();
        if (newTab) chrome.runtime.sendMessage({type:"OPEN_ZALO_LINK",url,active:!background});
        else location.assign(url);
      }
      async function refresh() {
        request.waiting = true;
        request.close?.();
        request.close = window.linkWarning.show({domain:new URL(url).hostname,level:"PENDING",missing:[],signals:[],quotes:[]},actions);
        const view = await ctx.resolve(entry,url);
        if (active !== request) return;
        if (!view || !valid()) return cancel();
        request.waiting = false;
        const proof = evidence(view);
        const saved = accepted.get(key);
        if (view.level==="GREEN" || (saved && saved.until>performance.now() && saved.proof===proof)) return open();
        request.close();
        request.close = window.linkWarning.show(view,{
          cancel,
          proceed(){
            if (key && valid()) accepted.set(key,{proof,until:performance.now()+300000});
            open();
          },
          family(){
            cancel();
            ctx.panel(view,"family");
          },
        });
      }
      return refresh();
    }

    const events = ["click","auxclick","keydown"];
    for (const name of events) document.addEventListener(name,intercept,true);
    return () => {
      cancel();
      unsubscribe();
      accepted.clear();
      for (const name of events) document.removeEventListener(name,intercept,true);
    };
  }
  window.linkNavigation = {start};
})();
