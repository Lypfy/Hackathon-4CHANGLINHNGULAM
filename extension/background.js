importScripts("api-config.js");

const { baseUrl: API_BASE, apiKey: API_KEY, maxImageBytes: MAX_IMAGE_BYTES } = globalThis.antiScamApi;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg"]);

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

async function fetchImageAsDataUri(srcUrl) {
  if (!srcUrl || !/^https?:\/\//i.test(srcUrl)) {
    return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
  }
  try {
    const response = await fetch(srcUrl, {
      signal: AbortSignal.timeout(8000),
      credentials: "omit",
    });
    if (!response.ok) {
      return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
    }
    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const buffer = await response.arrayBuffer();
    if (
      !ALLOWED_IMAGE_MIMES.has(contentType) ||
      buffer.byteLength === 0 ||
      buffer.byteLength > MAX_IMAGE_BYTES
    ) {
      return { notice: "Hãy chụp màn hình rồi dán (Ctrl+V) vào ô kiểm tra" };
    }
    return {
      imageBase64: `data:${contentType};base64,${arrayBufferToBase64(buffer)}`,
    };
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

async function analyzeForAutowatch(text) {
  const response = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": API_KEY,
    },
    body: JSON.stringify({
      source: "autowatch",
      text: text.slice(0, 5000),
    }),
    signal: AbortSignal.timeout(40000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function saveAutowatchResult(result, { force = false, focus = false } = {}) {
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
      ...(focus ? { focusExplanation: Date.now() } : {}),
    },
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "AUTOWATCH_OPEN_EXPLANATION") {
    if (sender.tab?.id !== undefined) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    }
    const task =
      message.isSingle && message.result
        ? saveAutowatchResult(message.result, { force: true, focus: true })
        : chrome.storage.session.set({
            pendingCheck: {
              text: message.text || "",
              source: "autowatch",
              focusExplanation: true,
              createdAt: Date.now(),
            },
          });
    task.then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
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
  if (
    message?.type !== "AUTOWATCH_ANALYZE" ||
    typeof message.text !== "string"
  ) {
    return false;
  }

  analyzeForAutowatch(message.text)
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
