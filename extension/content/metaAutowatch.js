(() => {
  const { owner, readItem } = globalThis.metaReaders;
  const { passesLocalFilter, buildActionButton, captureImageSync, showQrBubble, closeQrBubble } = globalThis.autowatchShared;
  const defaults = {metaAutowatchEnabled:true, metaAutoScanImagesEnabled:true};
  const settings = {...defaults};
  let active = false, timer, busy = false, epoch = 0;
  const visible = new Set();
  let observed = new WeakSet();
  const records = new Map();
  let openImage = null;
  const ui = '[data-famalert-ui], .antiscam-qr-bubble';
  async function send(message) {
    try {
      if (!chrome.runtime?.id) throw new Error('Extension context invalidated');
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (!chrome.runtime?.id || /context invalidated/i.test(String(error))) {
        settings.metaAutowatchEnabled = false;
        configure();
        if (!document.querySelector('[data-famalert-reload]')) {
          const notice = document.createElement('div');
          notice.dataset.famalertUi = '';
          notice.dataset.famalertReload = '';
          Object.assign(notice.style,{position:'fixed',bottom:'16px',left:'16px',zIndex:'2147483647',
            background:'#fffbeb',color:'#78350f',padding:'12px',border:'1px solid #d97706',borderRadius:'8px'});
          notice.textContent = 'FamAlert vừa được cập nhật. Tải lại trang để tiếp tục Tự canh. ';
          notice.appendChild(buildActionButton('Tải lại trang','NEUTRAL',() => location.reload()));
          document.body.appendChild(notice);
        }
      }
      return null;
    }
  }
  function schedule() {
    if (active && !timer) timer = setTimeout(() => { timer = null; scan(); }, 300);
  }
  function inView(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }
  function discover(el) {
    if (!(el instanceof Element) || el.closest(ui)) return;
    const add = root => {
      if (!observed.has(root)) { observed.add(root); viewport.observe(root); }
    };
    if (el.matches(owner)) add(el);
    el.querySelectorAll(owner).forEach(add);
  }
  const viewport = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting && e.target.isConnected) visible.add(e.target);
      else visible.delete(e.target);
    }
    schedule();
  });
  const mutations = new MutationObserver(changes => {
    for (const c of changes) {
      if (c.target.parentElement?.closest(ui) || c.target.closest?.(ui)) continue;
      for (const el of c.addedNodes) discover(el);
      schedule();
    }
  });
  function drop(rec) {
    if (rec.image) closeQrBubble(rec.target);
    if (openImage === rec) openImage = null;
    rec.bar?.remove();
    restoreHighlight(rec);
    records.delete(rec.target);
  }
  function restoreHighlight(rec) {
    for (const entry of rec.highlights || []) {
      for (const [property, value, priority] of entry.properties) {
        if (value) entry.target.style.setProperty(property,value,priority);
        else entry.target.style.removeProperty(property);
      }
    }
    rec.highlights = [];
  }
  function highlightMessage(rec, level) {
    if (rec.image) return;
    const candidates = readItem(rec.root)?.textTargets || [];
    const targets = candidates.filter(target => !candidates.some(other => other !== target && other.contains(target)));
    const colors = level === 'GREEN'
      ? {background:'#f0fdf4', color:'#166534', outline:'2px solid #16a34a'}
      : level === 'RED'
      ? {background:'#fef2f2', color:'#7f1d1d', outline:'2px solid #b91c1c'}
      : {background:'#fffbeb', color:'#78350f', outline:'2px solid #b45309'};
    const styles = {'background-color':colors.background, color:colors.color, display:'block',
      outline:colors.outline, 'outline-offset':'2px', 'border-radius':'8px', padding:'6px 10px'};
    rec.highlights = targets.map(target => {
      const properties = Object.keys(styles).map(property =>
        [property,target.style.getPropertyValue(property),target.style.getPropertyPriority(property)]);
      for (const [property,value] of Object.entries(styles)) target.style.setProperty(property,value,'important');
      return {target,properties};
    });
  }
  function valid(rec) {
    if (!active || rec.epoch !== epoch || !rec.root.isConnected || records.get(rec.target) !== rec) return false;
    const item = readItem(rec.root);
    if (!item || item.scope !== rec.scope || item.scopeKey !== rec.scopeKey || item.itemKey !== rec.itemKey) return false;
    if (rec.image) return settings.metaAutoScanImagesEnabled && item.images.includes(rec.target) && imageKey(rec.target) === rec.key;
    return rec.key === item.text;
  }
  const imageKey = img => [img.currentSrc || img.src,img.naturalWidth,img.naturalHeight].join('|');
  function make(item, target, key, image) {
    let rec = records.get(target);
    if (rec && !valid(rec)) { drop(rec); rec = null; }
    if (!rec) {
      rec = {...item,epoch,target,key,image,started:false};
      records.set(target,rec);
    }
    return rec;
  }
  function render(rec,result) {
    if (!valid(rec)) return;
    const bar = document.createElement('div');
    bar.dataset.famalertUi = '';
    Object.assign(bar.style,{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'6px',
      backgroundColor:'#ffffff',color:'#0f172a',padding:'6px',borderRadius:'8px',marginTop:'6px'});
    const button = (label,action) => bar.appendChild(buildActionButton(label,result?.level === 'GREEN' ? 'NEUTRAL' : result?.level || 'NEUTRAL',() => { if (valid(rec)) action(); }));
    if (!result) {
      button('Quét lỗi – thử lại',() => { drop(rec); schedule(); });
    } else {
      if (result.level === 'GREEN') {
        highlightMessage(rec,result.level);
        const badge = document.createElement('strong');
        badge.textContent = 'An toàn – chưa phát hiện dấu hiệu lừa đảo';
        badge.style.color = '#166534';
        badge.title = 'Kết quả dựa trên nội dung đã kiểm tra, không đảm bảo phát hiện mọi rủi ro.';
        if (!rec.highlights?.length) {
          bar.style.backgroundColor = '#f0fdf4';
          bar.style.border = '1px solid #16a34a';
        }
        bar.appendChild(badge);
        button('Xem kết quả',() => send({type:'META_OPEN_EXPLANATION',result}));
      }
      if (result.level === 'RED' || result.level === 'YELLOW') {
        highlightMessage(rec,result.level);
        const badge = document.createElement('strong');
        badge.textContent = result.level === 'RED' ? 'Nguy hiểm ' : 'Đáng ngờ ';
        badge.style.color = result.level === 'RED' ? '#b91c1c' : '#92400e';
        bar.appendChild(badge);
        button('Xem giải thích',() => send({type:'META_OPEN_EXPLANATION',result}));
      }
      if (rec.image) button(result.qr?.found ? 'Thông tin QR' : 'Kết quả phân tích ảnh',() => {
        openImage = rec; showQrBubble(rec.target,result);
      });
      button(result.level === 'GREEN' ? 'Ẩn kết quả' : 'Tắt cảnh báo',() => {
        bar.remove();
        restoreHighlight(rec);
        if (rec.image) closeQrBubble(rec.target);
        if (openImage === rec) openImage=null;
      });
    }
    rec.bar = bar;
    if (rec.image) (rec.target.closest('a') || rec.target).after(bar);
    else if (rec.highlights?.length) {
      Object.assign(bar.style,{backgroundColor:'transparent',padding:'0',fontSize:'12px',fontWeight:'normal'});
      rec.highlights[rec.highlights.length - 1].target.appendChild(bar);
    }
    else rec.root.appendChild(bar);
  }
  function analysisExcerpt(text) {
    if (text.length <= 2000) return text;
    const excerpts = [];
    for (let i = 0; i < text.length; i += 500) {
      const part = text.slice(i, i + 500);
      if (passesLocalFilter(part)) excerpts.push(part);
      if (excerpts.length === 4) break;
    }
    return (excerpts.join(" ") || text).slice(0, 2000);
  }
  async function scan() {
    if (!active) return;
    for (const rec of records.values()) {
      if (!rec.root.isConnected || !rec.target.isConnected ||
          (rec.image && !settings.metaAutoScanImagesEnabled) ||
          ((visible.has(rec.root) || openImage === rec) && !valid(rec))) drop(rec);
    }
    if (busy) return;
    const texts = [];
    let photo;
    for (const root of visible) {
      if (!root.isConnected) {visible.delete(root);continue;}
      if (!inView(root)) continue;
      const item = readItem(root);
      if (!item) continue;
      const shouldAnalyzeText = item.kind === 'message'
        ? passesLocalFilter(item.text)
        : item.text.trim().length >= 3;
      if (texts.length < 6 && shouldAnalyzeText) {
        const rec = make(item,root,item.text,false);
        if (!rec.started) texts.push(rec);
      }
      if (settings.metaAutoScanImagesEnabled && !photo) {
        for (const img of item.images) {
          if (!img.complete || Math.min(img.naturalWidth,img.naturalHeight)<90 || !inView(img)) continue;
          const rec = make(item,img,imageKey(img),true);
          if (!rec.started) {photo=rec;break;}
        }
      }
      if (texts.length===6 && photo) break;
    }
    if (!texts.length && !photo) return;
    busy=true;
    try {
      const jobs=[];
      if (texts.length) {
        texts.forEach(r => {r.started=true;});
        jobs.push(send({type:'AUTOWATCH_ANALYZE_BATCH',commit:false,items:texts.map((r,id)=>({id,text:analysisExcerpt(r.key)}))})
          .then(reply=>texts.forEach((r,id)=>render(r,reply?.results?.find(entry=>entry.id===id)))));
      }
      if (photo) {
        photo.started=true;
        jobs.push(send({type:'AUTOWATCH_ANALYZE_IMAGE',commit:false,...captureImageSync(photo.target)})
          .then(reply=>render(photo,reply?.result)));
      }
      await Promise.all(jobs);
    } finally {busy=false;schedule();}
  }
  function configure() {
    if (active === settings.metaAutowatchEnabled) {schedule();return;}
    active=settings.metaAutowatchEnabled;
    epoch++;
    if (active) {
      mutations.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['href','src','srcset','aria-label','aria-hidden','hidden','data-message-direction']});
      discover(document.body);
      document.addEventListener('load',schedule,true);
      window.addEventListener('scroll',schedule,true);
    } else {
      mutations.disconnect(); viewport.disconnect(); visible.clear(); observed=new WeakSet();
      clearTimeout(timer); timer=null;
      document.removeEventListener('load',schedule,true);
      window.removeEventListener('scroll',schedule,true);
      for (const rec of records.values()) drop(rec);
    }
  }
  chrome.storage.local.get(defaults, values => {Object.assign(settings,values);configure();});
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(defaults)) if (key in changes) settings[key]=changes[key].newValue ?? defaults[key];
    configure();
  });
})();
