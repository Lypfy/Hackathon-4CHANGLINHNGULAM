(() => {
  const SELECTORS = window.ZALO_SELECTORS || {
    chatContainer: "#messageViewContainer",
    messageItem:
      "[data-id^='div_ReceivedMsg'], .chat-message:not([data-id^='div_SentMsg']):not(.me)",
    messageText: "[data-id='div_ReceivedMsg_Text'], .text",
  };

  const HEADER_TITLE_SELECTOR =
    "header .header-title, .thread-chat-title, [data-id='div_Main_TabHeader'] .header-title";
  const MAX_BATCH_ITEMS = 6;
  const RECENT_SCAN_COUNT = 8;
  const DEBOUNCE_MS = 350;
  const MIN_INTERVAL_MS = 800;
  const MAX_CACHE_ENTRIES = 100;

  const SENSITIVE_RE =
    /(otp|mật khẩu|mat khau|password|mã pin|ma pin|căn cước|can cuoc|cccd|cmnd|hộ chiếu|ho chieu|giấy tờ|giay to|sinh trắc|sinh trac|khuôn mặt|khuon mat|vneid|định danh|dinh danh|công an|cong an|tòa án|toa an|viện kiểm sát|vien kiem sat|thuế|nộp phạt|nop phat|bưu phẩm|buu pham|khóa tài khoản|khoa tai khoan|khóa thẻ|khoa the|ngân hàng|ngan hang|số dư|so du|chuyển khoản|chuyen khoan|chuyển tiền|chuyen tien|mượn tiền|muon tien|vay tiền|vay tien|trả tiền|tra tien|nạp thẻ|nap the|tài khoản|tai khoan|xác minh|xac minh|nhận thưởng|nhan thuong|trúng thưởng|trung thuong|hoa hồng|hoa hong|việc nhẹ|viec nhe|đầu tư|dau tu|cài app|cai app|gấp|khẩn|chuyen gap|can gap)/i;
  const URL_RE =
    /(https?:\/\/[^\s]+|\b[a-z0-9-]+\.(com|vn|net|top|xyz|info|vip|club)(\.[a-z]{2,})?\b)/i;
  const PHONE_RE = /(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/;
  const STK_RE =
    /(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)[^\d]{0,20}\d{8,19}\b|\b\d{8,19}[^\d]{0,20}(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)/i;
  const TRIVIAL_RE =
    /^(ok|oke|okay|dạ|da|ừ|ờ|uh|uhm|vâng|vang|alo|hi|hello|haha|hihi|hehe|cảm ơn|cam on|thank|thanks|ăn cơm chưa|an com chua|được rồi|duoc roi)[!.?~ ]*$/i;

  let autowatchEnabled = false;
  let observer = null;
  let debounceTimer = null;
  let inFlight = false;
  let lastRequestAt = 0;
  let chatEpoch = 0;
  let currentChatKey = null;

  const pendingBatch = [];
  const resultCache = new Map();
  const observedNodes = new WeakSet();

  function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function rememberResult(hash, result) {
    if (!result) return;
    if (resultCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = resultCache.keys().next().value;
      if (oldest !== undefined) resultCache.delete(oldest);
    }
    resultCache.set(hash, result);
  }

  function sendRuntimeMessage(payload, callback) {
    if (!chrome.runtime?.id) {
      observer?.disconnect();
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime.lastError) {
          callback?.(null);
          return;
        }
        callback?.(response);
      });
    } catch {
      observer?.disconnect();
    }
  }

  function hasDirectSignal(text) {
    return (
      URL_RE.test(text) ||
      STK_RE.test(text) ||
      PHONE_RE.test(text) ||
      SENSITIVE_RE.test(text)
    );
  }

  function passesLocalFilter(text) {
    if (!text || text.length < 3 || TRIVIAL_RE.test(text)) return false;
    return hasDirectSignal(text) || text.length >= 12;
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
    target.querySelector(".antiscam-explain-btn")?.remove();
    Object.assign(target.style, {
      backgroundColor: "",
      color: "",
      border: "",
      borderRadius: "",
      padding: "",
    });
    target.removeAttribute("title");
  }

  function attachMessageBadge(node, result, text = "", isSingle = true) {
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

    target.querySelector(".antiscam-explain-btn")?.remove();
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "antiscam-explain-btn";
    btn.textContent = "Xem giải thích";
    Object.assign(btn.style, {
      display: "block",
      marginTop: "6px",
      padding: "4px 10px",
      fontSize: "13px",
      fontWeight: "700",
      borderRadius: "6px",
      border: `1px solid ${isRed ? "#b91c1c" : "#b45309"}`,
      backgroundColor: "#ffffff",
      color: isRed ? "#7f1d1d" : "#78350f",
      cursor: "pointer",
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      sendRuntimeMessage({
        type: "AUTOWATCH_OPEN_EXPLANATION",
        text,
        result,
        isSingle,
      });
    });
    target.appendChild(btn);
  }

  function scheduleFlush(delayMs = DEBOUNCE_MS) {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(flushBatch, delayMs);
  }

  function flushBatch() {
    debounceTimer = null;
    if (!autowatchEnabled || pendingBatch.length === 0 || inFlight) return;

    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) {
      scheduleFlush(MIN_INTERVAL_MS - elapsed);
      return;
    }

    if (pendingBatch.length > MAX_BATCH_ITEMS) {
      const overflow = pendingBatch.splice(
        0,
        pendingBatch.length - MAX_BATCH_ITEMS,
      );
      overflow.forEach((item) => item.nodes.forEach(clearMessageStyle));
    }

    const items = pendingBatch.splice(0, MAX_BATCH_ITEMS);
    const combinedText = items.map((i) => i.text).join("\n");
    const batchEpoch = chatEpoch;
    inFlight = true;
    lastRequestAt = Date.now();

    sendRuntimeMessage(
      {
        type: "AUTOWATCH_ANALYZE",
        text: combinedText,
        commit: false,
      },
      (response) => {
        inFlight = false;
        if (!response?.ok || !response.result) {
          items.forEach((item) => item.nodes.forEach(clearMessageStyle));
          if (pendingBatch.length > 0) scheduleFlush(200);
          return;
        }

        const { result } = response;
        if (result.level === "GREEN") {
          items.forEach((item) => {
            rememberResult(item.hash, result);
            item.nodes.forEach(clearMessageStyle);
          });
        } else {
          const hasAnyDirect = items.some((i) => i.direct);
          const isSingle = items.length === 1;
          items.forEach((item) => {
            if (!hasAnyDirect || item.direct || isSingle) {
              if (isSingle) rememberResult(item.hash, result);
              item.nodes.forEach((n) =>
                attachMessageBadge(n, result, item.text, isSingle),
              );
            } else {
              item.nodes.forEach(clearMessageStyle);
            }
          });
          if (batchEpoch === chatEpoch) {
            sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result });
          }
        }

        if (pendingBatch.length > 0) scheduleFlush(200);
      },
    );
  }

  function enqueueMessage(node) {
    if (!autowatchEnabled || observedNodes.has(node)) return;
    observedNodes.add(node);

    const text = extractMessageText(node);
    if (!passesLocalFilter(text)) return;

    const hash = hashText(text);
    const cached = resultCache.get(hash);
    if (cached) {
      attachMessageBadge(node, cached, text, true);
      if (cached.level === "RED" || cached.level === "YELLOW") {
        sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result: cached });
      }
      return;
    }

    const existing = pendingBatch.find((item) => item.hash === hash);
    if (existing) {
      if (!existing.nodes.includes(node)) {
        attachMessageBadge(node, null);
        existing.nodes.push(node);
      }
      return;
    }

    attachMessageBadge(node, null);
    pendingBatch.push({
      nodes: [node],
      text,
      hash,
      direct: hasDirectSignal(text),
    });
    scheduleFlush();
  }

  function getContainerMessages() {
    return [...document.querySelectorAll(SELECTORS.messageItem)].filter((n) =>
      n.closest(SELECTORS.chatContainer),
    );
  }

  function scanRecentInContainer() {
    if (!autowatchEnabled) return;
    const all = getContainerMessages();
    all.slice(0, -RECENT_SCAN_COUNT).forEach((n) => observedNodes.add(n));
    all.slice(-RECENT_SCAN_COUNT).forEach(enqueueMessage);
  }

  function getChatKey() {
    const titleEl = document.querySelector(HEADER_TITLE_SELECTOR);
    return titleEl?.textContent?.trim() || null;
  }

  function resetForChatSwitch(nextKey) {
    currentChatKey = nextKey;
    chatEpoch += 1;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    while (pendingBatch.length > 0) {
      const item = pendingBatch.pop();
      if (item) item.nodes.forEach(clearMessageStyle);
    }
    sendRuntimeMessage({ type: "AUTOWATCH_RESET" });
  }

  function startObserver() {
    currentChatKey = getChatKey();

    observer = new MutationObserver((mutations) => {
      if (!chrome.runtime?.id) {
        observer.disconnect();
        return;
      }

      const nextKey = getChatKey();
      const switchedByHeader =
        nextKey && nextKey !== currentChatKey && currentChatKey !== null;
      if (switchedByHeader) {
        resetForChatSwitch(nextKey);
      } else if (nextKey && currentChatKey === null) {
        currentChatKey = nextKey;
      }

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
        if (!switchedByHeader) resetForChatSwitch(nextKey);
        batch
          .slice(0, -RECENT_SCAN_COUNT)
          .forEach((n) => observedNodes.add(n));
        batch.slice(-RECENT_SCAN_COUNT).forEach(enqueueMessage);
        return;
      }

      batch.forEach(enqueueMessage);
      if (switchedByHeader && batch.length === 0) {
        setTimeout(scanRecentInContainer, 150);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.storage.local.get({ autowatchEnabled: false }, (data) => {
    autowatchEnabled = Boolean(data.autowatchEnabled);
    if (autowatchEnabled) scanRecentInContainer();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.autowatchEnabled) {
      autowatchEnabled = Boolean(changes.autowatchEnabled.newValue);
      if (autowatchEnabled) scanRecentInContainer();
      else resetForChatSwitch(currentChatKey);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startObserver);
  } else {
    startObserver();
  }
})();
