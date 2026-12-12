const API_BASE = "http://localhost:3000";
const API_KEY = "dev-local-key";
const USE_MOCK = true;

const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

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

function buildMockAutowatchResult(text) {
  const lower = (text || "").toLowerCase();
  const isRed =
    /(xacminh|vietcombank|vneid|cong an|công an|otp|nhan thuong|nhận thưởng|viec nhe|việc nhẹ|\.top|\.xyz)/i.test(
      lower,
    );
  if (isRed) {
    return {
      requestId: `mock-${Date.now()}`,
      level: "RED",
      headline: "Cảnh báo nguy hiểm! Có dấu hiệu lừa đảo",
      reasons: [
        {
          code: "AUTOWATCH_HIGH_RISK",
          severity: "critical",
          title: "Tin nhắn này có dấu hiệu lừa đảo",
          evidence: text.slice(0, 120),
        },
      ],
      advice: [
        "Đừng vội nhấn vào đường link trong tin nhắn.",
        "Tuyệt đối không chia sẻ mã OTP hay thông tin tài khoản ngân hàng.",
        "Nếu tin nhắn được gửi từ người quen, hãy gọi trực tiếp để xác nhận.",
      ],
      citations: [],
      qr: null,
      sms: { triggered: true, status: "sent", recipients: 1 },
      speechText:
        "Cảnh báo! Tin nhắn này có dấu hiệu lừa đảo. Bạn không nên nhấn vào đường link, cung cấp mã OTP hoặc chuyển tiền khi chưa xác minh thông tin.",
      source: "autowatch",
    };
  }
  return {
    requestId: `mock-${Date.now()}`,
    level: "YELLOW",
    headline: "Cần chú ý – bạn nên kiểm tra lại thông tin",
    reasons: [
      {
        code: "AUTOWATCH_SUSPICIOUS",
        severity: "warning",
        title: "Tin nhắn có một số nội dung hơi bất thường",
        evidence: text.slice(0, 120),
      },
    ],
    advice: [
      "Bạn nên kiểm tra lại thông tin với người gửi trước khi làm theo.",
      "Nếu có yêu cầu chuyển tiền hoặc cung cấp thông tin cá nhân, hãy xác minh thật kỹ.",
    ],
    citations: [],
    qr: null,
    sms: { triggered: false, status: "not_needed", recipients: 0 },
    speechText:
      "Tin nhắn này có một số dấu hiệu cần chú ý. Bạn đừng vội làm theo yêu cầu, hãy kiểm tra lại với người gửi để chắc chắn thông tin là chính xác nhé.",
    source: "autowatch",
  };
}

async function analyzeForAutowatch(text) {
  if (USE_MOCK) {
    return buildMockAutowatchResult(text);
  }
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
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (
    message?.type !== "AUTOWATCH_ANALYZE" ||
    typeof message.text !== "string"
  ) {
    return false;
  }

  analyzeForAutowatch(message.text)
    .then(async (result) => {
      if (result?.level === "RED") {
        await chrome.storage.session.set({
          latestAutowatchResult: {
            ...result,
            source: "autowatch",
            receivedAt: Date.now(),
          },
        });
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
