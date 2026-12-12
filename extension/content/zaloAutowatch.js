(() => {
  const SELECTORS = window.ZALO_SELECTORS || {
    chatContainer: "#messageViewContainer",
    messageItem: "[data-id^='div_ReceivedMsg'], .chat-message",
    messageText: "[data-id='div_ReceivedMsg_Text'], .text",
  };

  const MAX_QUEUE = 5;
  const MIN_INTERVAL_MS = 2000;
  const RISK_KEYWORDS_RE =
    /(otp|công an|cong an|chuyển khoản|chuyen khoan|chuyển tiền|chuyen tien|nhận thưởng|nhan thuong|việc nhẹ|viec nhe|cài app|cai app|định danh|dinh danh|vneid|gấp|khẩn|chuyen gap|can gap|giấy tờ|giay to|mượn tiền|muon tien|vay tiền|vay tien|nạp thẻ|nap the|tài khoản|tai khoan|xác minh|xac minh)/i;
  const URL_RE =
    /(https?:\/\/[^\s]+|\b[a-z0-9-]+\.(com|vn|net|top|xyz|info|vip|club)(\.[a-z]{2,})?\b)/i;
  const PHONE_RE = /(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/;
  const STK_RE =
    /(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)[^\d]{0,20}\d{8,19}\b|\b\d{8,19}[^\d]{0,20}(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)/i;

  let autowatchEnabled = false;
  let lastRequestAt = 0;
  let queueTimer = null;
  const queue = [];
  const seenHashes = new Set();
  const observedNodes = new WeakSet();

  function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function passesLocalFilter(text) {
    if (!text || text.length < 4) return false;
    return (
      URL_RE.test(text) ||
      STK_RE.test(text) ||
      PHONE_RE.test(text) ||
      RISK_KEYWORDS_RE.test(text)
    );
  }

  function extractMessageText(node) {
    if (!(node instanceof Element)) return "";
    const textEl = node.matches(SELECTORS.messageText)
      ? node
      : node.querySelector(SELECTORS.messageText);
    return (textEl?.textContent || node.textContent || "").trim();
  }

  function getBadgeTarget(node) {
    return node.matches(SELECTORS.messageText)
      ? node
      : node.querySelector(SELECTORS.messageText) || node;
  }

  function clearMessageStyle(node) {
    const target = getBadgeTarget(node);
    Object.assign(target.style, {
      backgroundColor: "",
      color: "",
      border: "",
      borderRadius: "",
      padding: "",
    });
    target.removeAttribute("title");
  }

  function attachMessageBadge(node, result) {
    if (!result) {
      const target = getBadgeTarget(node);
      Object.assign(target.style, {
        backgroundColor: "#fffbeb",
        border: "2px dashed #d97706",
        borderRadius: "8px",
        padding: "6px 10px",
      });
      target.title = "Đang kiểm tra...";
      return;
    }
    if (result.level === "GREEN") {
      clearMessageStyle(node);
      return;
    }
    const target = getBadgeTarget(node);
    const isRed = result.level === "RED";

    Object.assign(target.style, {
      backgroundColor: isRed ? "#fef2f2" : "#fffbeb",
      color: isRed ? "#7f1d1d" : "#78350f",
      border: `2px solid ${isRed ? "#b91c1c" : "#b45309"}`,
      borderRadius: "8px",
      padding: "6px 10px",
    });
    target.title = isRed
      ? "Nguy hiểm – đừng làm theo"
      : "Đáng ngờ – hãy xác minh trước khi làm theo";
  }

  function processQueue() {
    if (queueTimer) {
      clearTimeout(queueTimer);
      queueTimer = null;
    }
    if (!autowatchEnabled || queue.length === 0) return;

    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) {
      queueTimer = setTimeout(processQueue, MIN_INTERVAL_MS - elapsed);
      return;
    }

    const item = queue.shift();
    lastRequestAt = Date.now();

    chrome.runtime.sendMessage(
      { type: "AUTOWATCH_ANALYZE", text: item.text },
      (response) => {
        if (chrome.runtime.lastError || !response?.ok || !response.result) {
          clearMessageStyle(item.node);
          processQueue();
          return;
        }
        const { result } = response;
        attachMessageBadge(item.node, result);
        processQueue();
      },
    );
  }

  function enqueueMessage(node) {
    if (!autowatchEnabled || observedNodes.has(node)) return;
    observedNodes.add(node);

    const text = extractMessageText(node);
    if (!passesLocalFilter(text)) return;

    const hash = hashText(text);
    if (seenHashes.has(hash)) return;
    seenHashes.add(hash);

    if (queue.length >= MAX_QUEUE) {
      const dropped = queue.shift();
      if (dropped) clearMessageStyle(dropped.node);
    }
    attachMessageBadge(node, null);
    queue.push({ node, text });
    processQueue();
  }

  function markExistingMessages() {
    document.querySelectorAll(SELECTORS.messageItem).forEach((node) => {
      observedNodes.add(node);
    });
  }

  function startObserver() {
    markExistingMessages();

    const observer = new MutationObserver((mutations) => {
      if (!autowatchEnabled) return;
      const batch = [];
      for (const mutation of mutations) {
        for (const added of mutation.addedNodes) {
          if (!(added instanceof Element)) continue;
          const items = added.matches(SELECTORS.messageItem)
            ? [added]
            : [...added.querySelectorAll(SELECTORS.messageItem)];
          for (const item of items) {
            if (
              !observedNodes.has(item) &&
              item.closest(SELECTORS.chatContainer)
            ) {
              batch.push(item);
            }
          }
        }
      }
      if (batch.length > 3) {
        batch.slice(0, -8).forEach((n) => observedNodes.add(n));
        batch.slice(-8).forEach(enqueueMessage);
        return;
      }
      batch.forEach(enqueueMessage);
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.storage.local.get({ autowatchEnabled: false }, (data) => {
    autowatchEnabled = Boolean(data.autowatchEnabled);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.autowatchEnabled) {
      autowatchEnabled = Boolean(changes.autowatchEnabled.newValue);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startObserver);
  } else {
    startObserver();
  }
})();
