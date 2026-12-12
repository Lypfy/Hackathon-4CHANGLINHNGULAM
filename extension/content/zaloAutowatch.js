(() => {
  const SELECTORS = window.ZALO_SELECTORS || {
    chatContainer: "#messageViewContainer, main",
    messageItem: "[data-id^='div_ReceivedMsg'], .chat-message",
    messageText: "[data-id='div_ReceivedMsg_Text'], .text",
  };

  const MAX_QUEUE = 5;
  const MIN_INTERVAL_MS = 5000;
  const RISK_KEYWORDS_RE = /(otp|công an|cong an|chuyển khoản|chuyen khoan|nhận thưởng|nhan thuong|việc nhẹ|viec nhe|cài app|cai app|định danh|dinh danh|vneid)/i;
  const URL_RE = /(https?:\/\/[^\s]+|\b[a-z0-9-]+\.(com|vn|net|top|xyz|info|vip|club)(\.[a-z]{2,})?\b)/i;
  const PHONE_RE = /(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/;
  const STK_RE = /(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)[^\d]{0,20}\d{8,19}\b|\b\d{8,19}[^\d]{0,20}(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)/i;

  let autowatchEnabled = true;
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

  function showRedBanner(result) {
    let banner = document.getElementById("lachan-red-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "lachan-red-banner";
      Object.assign(banner.style, {
        position: "fixed",
        top: "0",
        left: "0",
        right: "0",
        zIndex: "2147483647",
        backgroundColor: "#b91c1c",
        color: "#ffffff",
        padding: "14px 20px",
        fontSize: "18px",
        fontWeight: "700",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
      });
      document.body.appendChild(banner);
    }

    banner.innerHTML = "";
    const msg = document.createElement("span");
    msg.textContent = `⛔ CẢNH BÁO LỪA ĐẢO: ${result.headline || "Nguy hiểm – đừng làm theo"}`;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Đóng cảnh báo";
    Object.assign(closeBtn.style, {
      minHeight: "40px",
      padding: "6px 14px",
      fontSize: "16px",
      fontWeight: "700",
      backgroundColor: "#ffffff",
      color: "#7f1d1d",
      border: "none",
      borderRadius: "6px",
      cursor: "pointer",
    });
    closeBtn.addEventListener("click", () => banner.remove());

    banner.append(msg, closeBtn);
  }

  function attachMessageBadge(node, result) {
    if (!result || result.level === "GREEN") return;
    if (node.querySelector(".lachan-msg-badge")) return;

    const badge = document.createElement("div");
    badge.className = "lachan-msg-badge";
    const isRed = result.level === "RED";
    badge.textContent = isRed
      ? "⛔ Nguy hiểm – đừng làm theo (xem bảng bên phải)"
      : "⚠️ Đáng ngờ – hãy xác minh trước khi làm theo";

    Object.assign(badge.style, {
      marginTop: "6px",
      padding: "6px 10px",
      borderRadius: "6px",
      fontSize: "15px",
      fontWeight: "700",
      backgroundColor: isRed ? "#fef2f2" : "#fffbeb",
      color: isRed ? "#7f1d1d" : "#78350f",
      border: `2px solid ${isRed ? "#b91c1c" : "#b45309"}`,
    });

    node.appendChild(badge);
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
          processQueue();
          return;
        }
        const { result } = response;
        attachMessageBadge(item.node, result);
        if (result.level === "RED") {
          showRedBanner(result);
        }
        processQueue();
      }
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
      queue.shift();
    }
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
      for (const mutation of mutations) {
        for (const added of mutation.addedNodes) {
          if (!(added instanceof Element)) continue;
          if (added.matches(SELECTORS.messageItem)) {
            enqueueMessage(added);
          } else {
            added.querySelectorAll(SELECTORS.messageItem).forEach(enqueueMessage);
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.storage.local.get({ autowatchEnabled: true }, (data) => {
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
