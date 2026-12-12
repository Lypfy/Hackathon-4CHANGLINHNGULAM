importScripts("api-config.js");

const { baseUrl: API_BASE, apiKey: API_KEY, maxImageBytes: MAX_IMAGE_BYTES } = globalThis.antiScamApi;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg"]);
const MAX_DIMENSION = 3000;

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "check-link",
      title: "Kiểm tra link này",
      contexts: ["link"],
    });
    chrome.contextMenus.create({
      id: "check-image",
      title: "Kiểm tra ảnh này",
      contexts: ["image"],
    });
    chrome.contextMenus.create({
      id: "check-selection",
      title: "Kiểm tra đoạn chữ này",
      contexts: ["selection"],
    });
  });
});

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function normalizeImageBlob(blob, contentType) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    if (!ALLOWED_IMAGE_MIMES.has(contentType) || blob.size === 0 || blob.size > MAX_IMAGE_BYTES) {
      return null;
    }
    const buf = await blob.arrayBuffer();
    return `data:${contentType};base64,${arrayBufferToBase64(buf)}`;
  }

  const bmp = await createImageBitmap(blob);
  try {
    const maxSide = Math.max(bmp.width, bmp.height);
    const scale = Math.min(1, MAX_DIMENSION / maxSide, Math.sqrt(7_500_000 / (bmp.width * bmp.height)));
    const withinPixels = bmp.width * bmp.height <= 7_500_000;
    if (
      scale === 1 &&
      withinPixels &&
      ALLOWED_IMAGE_MIMES.has(contentType) &&
      blob.size > 0 &&
      blob.size <= MAX_IMAGE_BYTES
    ) {
      const buf = await blob.arrayBuffer();
      return `data:${contentType};base64,${arrayBufferToBase64(buf)}`;
    }

    const width = Math.max(1, Math.round(bmp.width * scale));
    const height = Math.max(1, Math.round(bmp.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bmp, 0, 0, width, height);

    let outMime = "image/png";
    let outBlob = await canvas.convertToBlob({ type: outMime });
    if (outBlob.size > MAX_IMAGE_BYTES) {
      outMime = "image/jpeg";
      outBlob = await canvas.convertToBlob({ type: outMime, quality: 0.95 });
    }
    if (outBlob.size === 0 || outBlob.size > MAX_IMAGE_BYTES) return null;
    const outBuf = await outBlob.arrayBuffer();
    return `data:${outMime};base64,${arrayBufferToBase64(outBuf)}`;
  } finally {
    bmp.close();
  }
}

async function fetchImageAsDataUri(srcUrl) {
  if (!srcUrl || !/^https?:\/\//i.test(srcUrl)) {
    return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
  }
  try {
    const response = await fetch(srcUrl, {
      signal: AbortSignal.timeout(10000),
      credentials: "omit",
    });
    if (!response.ok) {
      return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
    }
    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const blob = await response.blob();
    const dataUri = await normalizeImageBlob(blob, contentType);
    if (!dataUri) {
      return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
    }
    return { imageBase64: dataUri };
  } catch {
    return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (tab?.id !== undefined) {
    chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  }
  let pendingCheck = null;
  if (info.menuItemId === "check-link" && info.linkUrl) {
    pendingCheck = { url: info.linkUrl, createdAt: Date.now() };
  } else if (info.menuItemId === "check-selection" && info.selectionText) {
    pendingCheck = { text: info.selectionText.trim(), createdAt: Date.now() };
  } else if (info.menuItemId === "check-image") {
    const imagePayload = await fetchImageAsDataUri(info.srcUrl);
    pendingCheck = { ...imagePayload, createdAt: Date.now() };
  }
  if (pendingCheck) {
    await chrome.storage.session.set({ pendingCheck });
  }
});

async function analyzeForAutowatch(payload) {
  const response = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": API_KEY,
    },
    body: JSON.stringify({
      source: "autowatch",
      ...(payload.text ? { text: String(payload.text).slice(0, 5000) } : {}),
      ...(payload.imageBase64 ? { imageBase64: payload.imageBase64 } : {}),
    }),
    signal: AbortSignal.timeout(40000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function saveAutowatchResult(
  result,
  { force = false, focus = false, text = "", imageBase64 = "" } = {},
) {
  if (result?.level !== "RED" && result?.level !== "YELLOW") return;
  if (!force && result.level === "YELLOW") {
    const { latestAutowatchResult: prev } = await chrome.storage.session.get(
      "latestAutowatchResult",
    );
    if (prev?.level === "RED") return;
  }
  await chrome.storage.session.set({
    latestAutowatchResult: {
      ...result,
      source: "autowatch",
      receivedAt: Date.now(),
      ...(text ? { analyzedText: text } : {}),
      ...(imageBase64 ? { analyzedImage: imageBase64 } : {}),
      ...(focus ? { focusExplanation: Date.now() } : {}),
    },
  });
}

async function openLinkPanel(tabId,view,action) {
  const opened = chrome.sidePanel.open({tabId});
  const key = "pendingLinkView:"+tabId;
  await Promise.all([opened,chrome.storage.session.set({
    [key]:{id:crypto.randomUUID(),time:Date.now(),view,action}
  })]);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OPEN_ZALO_LINK") {
    if (sender.origin !== "https://chat.zalo.me" || !sender.tab?.id || typeof message.active !== "boolean" ||
        typeof message.url !== "string" || !/^https?:$/.test(URL.parse(message.url)?.protocol)) return;
    chrome.tabs.create({url:message.url,active:message.active,windowId:sender.tab.windowId});
    return;
  }
  if (message?.type === "ANALYZE_LINKS") {
    if (sender.origin !== "https://chat.zalo.me" || !sender.tab?.id) return;
    fetch(API_BASE+"/api/analyze-links", {
      method:"POST", headers:{"Content-Type":"application/json","X-Api-Key":API_KEY},
      body:JSON.stringify(message.input),signal:AbortSignal.timeout(5000),redirect:"error",
    }).then(res=>res.ok ? res.json() : null).then(sendResponse).catch(()=>sendResponse(null));
    return true;
  }
  if (message?.type === "LINK_PANEL") {
    const {view,action} = message;
    if (sender.origin !== "https://chat.zalo.me" || !sender.tab?.id ||
        !["details","family"].includes(action) || !["RED","YELLOW","UNKNOWN"].includes(view?.level) ||
        typeof view.domain !== "string" || ![view.signals,view.quotes,view.missing].every(Array.isArray)) return;
    openLinkPanel(sender.tab.id,view,action).then(()=>sendResponse({ok:true}),()=>sendResponse({ok:false}));
    return true;
  }
  if (message?.type === "META_OPEN_EXPLANATION" && sender.tab?.id != null && message.result) {
    const tabId = sender.tab.id;
    const key = "metaExplanation:" + tabId;
    Promise.all([
      chrome.sidePanel.open({ tabId }),
      chrome.storage.session.set({ [key]: { ...message.result, source: "autowatch", platform: "meta", focusExplanation: Date.now() } }),
    ]).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "AUTOWATCH_OPEN_EXPLANATION") {
    if (sender.tab?.id !== undefined) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    }
    const task =
      message.isSingle && message.result
        ? saveAutowatchResult(message.result, {
            force: true,
            focus: true,
            text: message.text || "",
            imageBase64: message.imageBase64 || "",
          })
        : chrome.storage.session.set({
            pendingCheck: {
              text: message.text || "",
              ...(message.imageBase64 ? { imageBase64: message.imageBase64 } : {}),
              source: "autowatch",
              focusExplanation: true,
              createdAt: Date.now(),
            },
          });
    task.then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "AUTOWATCH_CHECK_IMAGE_MANUAL") {
    if (sender.tab?.id !== undefined) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    }
    (async () => {
      const payload = message.imageBase64
        ? { imageBase64: message.imageBase64 }
        : await fetchImageAsDataUri(message.srcUrl);
      await chrome.storage.session.set({
        pendingCheck: {
          ...payload,
          source: "autowatch",
          focusExplanation: true,
          createdAt: Date.now(),
        },
      });
      sendResponse({ ok: Boolean(payload.imageBase64) });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "AUTOWATCH_ANALYZE_IMAGE") {
    (async () => {
      const dataUri =
        message.imageBase64 || (await fetchImageAsDataUri(message.srcUrl)).imageBase64;
      if (!dataUri) {
        sendResponse({ ok: false, error: "Unreadable image" });
        return;
      }
      const result = await analyzeForAutowatch({ imageBase64: dataUri });
      if (message.commit !== false) await saveAutowatchResult(result);
      sendResponse({ ok: true, result });
    })().catch((error) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Image analyze failed",
      });
    });
    return true;
  }

  if (message?.type === "AUTOWATCH_RESET") {
    chrome.storage.session
      .remove("latestAutowatchResult")
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "AUTOWATCH_RESTORE" && message.result) {
    saveAutowatchResult(message.result)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "AUTOWATCH_ANALYZE_BATCH" && Array.isArray(message.items)) {
    fetch(`${API_BASE}/api/analyze-batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
      body: JSON.stringify({ items: message.items }),
      signal: AbortSignal.timeout(40000),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(async (data) => {
        const results = Array.isArray(data?.results) ? data.results : [];
        const top =
          results.find((r) => r.level === "RED") ||
          results.find((r) => r.level === "YELLOW");
        if (top && message.commit !== false) await saveAutowatchResult(top);
        sendResponse({ ok: true, results });
      })
      .catch((error) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Batch failed",
        });
      });
    return true;
  }

  if (
    message?.type !== "AUTOWATCH_ANALYZE" ||
    typeof message.text !== "string"
  ) {
    return false;
  }

  analyzeForAutowatch({ text: message.text })
    .then(async (result) => {
      if (message.commit !== false) {
        await saveAutowatchResult(result);
      }
      sendResponse({ ok: true, result });
    })
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Analyze failed",
      });
    });

  return true;
});

chrome.tabs?.onRemoved.addListener(tabId => chrome.storage.session.remove("metaExplanation:" + tabId));
