(() => {
  const { passesLocalFilter, buildActionButton, captureImageSync, showQrBubble, closeQrBubble } = globalThis.autowatchShared;
  const SELECTORS = window.ZALO_SELECTORS || {
    chatContainer: "#messageViewContainer",
    messageItem:
      "[data-id^='div_ReceivedMsg'], [data-id^='div_LastReceivedMsg'], .chat-message:not([data-id^='div_SentMsg']):not(.me)",
    messageText: "[data-id='div_ReceivedMsg_Text'], .text",
  };

  const HEADER_TITLE_SELECTOR =
    "header .header-title, .thread-chat-title, [data-id='div_Main_TabHeader'] .header-title";
  const EXCLUDED_IMG_ANCESTOR =
    ".zavatar, .avatar, [class*='avatar'], [class*='reaction'], [class*='emoji'], [class*='sticker']";
  const MAX_BATCH_ITEMS = 6;
  const RECENT_SCAN_COUNT = 8;
  const DEBOUNCE_MS = 350;
  const MIN_INTERVAL_MS = 800;
  const MAX_CACHE_ENTRIES = 100;
  const MIN_CONTENT_IMG_PX = 90;
  let autowatchEnabled = false;
  let autoScanImagesEnabled = false;
  let observer = null;
  let debounceTimer = null;
  let inFlight = false;
  let imageInFlight = false;
  let lastRequestAt = 0;
  let chatEpoch = 0;
  let currentChatKey = null;

  const pendingBatch = [];
  const pendingImageQueue = [];
  const resultCache = new Map();
  const imageCache = new Map();
  const observedTextNodes = new WeakSet();
  let observedImages = new WeakMap();
  const imageLoadListeners = new WeakSet();
  let activeImageRequest = null;
  const dismissedMessages = new WeakMap();
  const originalMessageStyles = new WeakMap();

  function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function rememberCache(map, key, result) {
    if (!key || !result) return;
    if (map.size >= MAX_CACHE_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, result);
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

  function extractMessageText(node) {
    if (!(node instanceof Element)) return "";
    const textEl = node.matches(SELECTORS.messageText)
      ? node
      : node.querySelector(SELECTORS.messageText);
    if (!textEl) return "";
    const clone = textEl.cloneNode(true);
    if (clone instanceof Element) {
      clone
        .querySelectorAll(".antiscam-explain-btn, .antiscam-dismiss-btn, .antiscam-img-bar, .antiscam-link, .antiscam-link-summary")
        .forEach((el) => el.remove());
    }
    if (window.linkContext) {
      for (const link of clone.querySelectorAll(SELECTORS.link)) {
        const url = window.linkContext.targetUrl(link);
        if (url) link.replaceWith(" " + url + " ");
      }
    }
    return (clone.textContent || "").trim();
  }

  function getBadgeTarget(node) {
    return node.matches(SELECTORS.messageText)
      ? node
      : node.querySelector(SELECTORS.messageText) || node;
  }

  function clearMessageStyle(node) {
    const target = getBadgeTarget(node);
    target.querySelector(".antiscam-explain-btn")?.remove();
    target.querySelector(".antiscam-dismiss-btn")?.remove();
    const original = originalMessageStyles.get(target);
    if (!original) return;
    for (const attribute of ["style", "title"]) {
      if (original[attribute] === null) target.removeAttribute(attribute);
      else target.setAttribute(attribute, original[attribute]);
    }
    originalMessageStyles.delete(target);
  }

  function isMessageDismissed(node) {
    return dismissedMessages.has(node) &&
      dismissedMessages.get(node) === extractMessageText(node);
  }

  function attachMessageBadge(node, result, text = "", isSingle = true) {
    if (isMessageDismissed(node)) {
      clearMessageStyle(node);
      return;
    }
    const badgeTarget = getBadgeTarget(node);
    if (!originalMessageStyles.has(badgeTarget)) {
      originalMessageStyles.set(badgeTarget, {
        style: badgeTarget.getAttribute("style"),
        title: badgeTarget.getAttribute("title"),
      });
    }
    if (!result) {
      const target = getBadgeTarget(node);
      Object.assign(target.style, {
        display: "block",
        boxSizing: "border-box",
        maxWidth: "100%",
        backgroundColor: "#fffbeb",
        outline: "2px dashed #d97706",
        outlineOffset: "-2px",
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
      display: "block",
      boxSizing: "border-box",
      maxWidth: "100%",
      backgroundColor: isRed ? "#fef2f2" : "#fffbeb",
      color: isRed ? "#7f1d1d" : "#78350f",
      border: "none",
      outline: "none",
      boxShadow: `inset 0 0 0 2px ${isRed ? "#b91c1c" : "#b45309"}`,
      borderRadius: "8px",
      padding: "6px 10px",
    });
    target.title = isRed
      ? "Nguy hiểm – đừng làm theo"
      : "Đáng ngờ – hãy xác minh trước khi làm theo";

    target.querySelector(".antiscam-explain-btn")?.remove();
    target.querySelector(".antiscam-dismiss-btn")?.remove();
    const btn = buildActionButton("Xem giải thích", result.level, () => {
      sendRuntimeMessage({
        type: "AUTOWATCH_OPEN_EXPLANATION",
        text,
        result,
        isSingle,
      });
    });
    btn.className = "antiscam-explain-btn";
    target.appendChild(btn);
    const dismissBtn = buildActionButton("Tắt cảnh báo", "NEUTRAL", () => {
      dismissedMessages.set(node, extractMessageText(node));
      clearMessageStyle(node);
    });
    dismissBtn.className = "antiscam-dismiss-btn";
    dismissBtn.style.marginLeft = "8px";
    dismissBtn.setAttribute("aria-label", "Tắt cảnh báo cho tin nhắn này");
    target.appendChild(dismissBtn);
  }

  function isExcludedImage(img) {
    const excluded = img.closest(EXCLUDED_IMG_ANCESTOR);
    if (!excluded) return false;
    const photo = img.closest("[data-id='div_ReceivedMsg_Photo'], [data-id='div_LastReceivedMsg_Photo']");
    return !photo || photo.contains(excluded);
  }

  function isContentImage(img) {
    if (!(img instanceof HTMLImageElement)) return false;
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) return false;
    if (isExcludedImage(img)) return false;
    const src = img.currentSrc || img.src || "";
    if (!src || src.startsWith("data:image/svg")) return false;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    return w >= MIN_CONTENT_IMG_PX && h >= MIN_CONTENT_IMG_PX;
  }

  function getImageKey(img) {
    return [img.currentSrc || img.src || "", img.naturalWidth, img.naturalHeight].join("|");
  }

  function getOrCreateImageBar(img) {
    const container = img.parentElement;
    if (!container) return document.createElement("div");
    if (getComputedStyle(container).position === "static") {
      container.style.position = "relative";
    }
    const existing = [...container.children].find((el) =>
      el.classList.contains("antiscam-img-bar"),
    );
    if (existing) return existing;
    const bar = document.createElement("div");
    bar.className = "antiscam-img-bar";
    Object.assign(bar.style, {
      position: "absolute",
      left: "8px",
      bottom: "8px",
      zIndex: "20",
      display: "block",
      boxSizing: "border-box",
      maxWidth: "calc(100% - 16px)",
      pointerEvents: "auto",
    });
    container.appendChild(bar);
    return bar;
  }

  function addQrInfoButton(bar, img, result) {
    const btn = buildActionButton(result.qr?.found ? "Thông tin QR" : "Kết quả phân tích ảnh", "NEUTRAL", () => showQrBubble(img, result));
    btn.style.marginLeft = "8px";
    bar.appendChild(btn);
  }

  function clearImageDecoration(img) {
    img.style.outline = "";
    img.style.outlineOffset = "";
    img.style.borderRadius = "";
    const container = img.parentElement;
    container
      ?.querySelectorAll(":scope > .antiscam-img-bar")
      .forEach((el) => el.remove());
  }

  function renderManualImageButton(img) {
    img.style.outline = "";
    img.style.outlineOffset = "";
    const bar = getOrCreateImageBar(img);
    bar.replaceChildren();
    Object.assign(bar.style, {
      padding: "0",
      backgroundColor: "transparent",
      boxShadow: "none",
    });
    const btn = buildActionButton("Kiểm tra ảnh / QR", "NEUTRAL", (buttonEl) => {
      const captured = captureImageSync(img);
      if (!captured) {
        buttonEl.textContent = "Ảnh đang tải — bấm lại khi ảnh rõ";
        return;
      }
      const requestEpoch = chatEpoch;
      const source = getImageKey(img);
      const originalLabel = buttonEl.textContent;
      buttonEl.textContent = "Đang quét ảnh / QR...";
      buttonEl.disabled = true;
      const pendingBubble = showQrBubble(img, null);
      sendRuntimeMessage(
        {
          type: "AUTOWATCH_ANALYZE_IMAGE",
          commit: false,
          ...captured,
        },
        (response) => {
          buttonEl.textContent = originalLabel;
          buttonEl.disabled = false;
          if (!img.isConnected || requestEpoch !== chatEpoch || source !== getImageKey(img)) return;
          if (!response?.ok || !response.result) {
            buttonEl.textContent = "Quét lỗi — bấm để thử lại";
            if (pendingBubble.isConnected) showQrBubble(img, { error: true });
            return;
          }
          rememberCache(imageCache, getImageKey(img), response.result);
          applyImageAnalysisDecoration(img, response.result);
          if (pendingBubble.isConnected) showQrBubble(img, response.result);
        },
      );
    });
    btn.style.marginTop = "0";
    bar.appendChild(btn);
  }

  function applyImageAnalysisDecoration(img, result) {
    if (!result) {
      img.style.outline = "2px dashed #d97706";
      img.style.outlineOffset = "-2px";
      img.style.borderRadius = "6px";
      const bar = getOrCreateImageBar(img);
      bar.replaceChildren();
      Object.assign(bar.style, {
        padding: "4px 8px",
        borderRadius: "6px",
        backgroundColor: "#fffbeb",
        color: "#78350f",
        fontSize: "13px",
        fontWeight: "600",
        boxShadow: "inset 0 0 0 1px #d97706",
      });
      bar.textContent = "Đang quét ảnh / QR...";
      return;
    }

    if (result.level === "GREEN") {
      clearImageDecoration(img);
      addQrInfoButton(getOrCreateImageBar(img), img, result);
      return;
    }

    const isRed = result.level === "RED";
    img.style.outline = `3px solid ${isRed ? "#b91c1c" : "#b45309"}`;
    img.style.outlineOffset = "-3px";
    img.style.borderRadius = "6px";

    const bar = getOrCreateImageBar(img);
    bar.replaceChildren();
    Object.assign(bar.style, {
      padding: "6px 10px",
      borderRadius: "6px",
      backgroundColor: isRed ? "#fef2f2" : "#fffbeb",
      color: isRed ? "#7f1d1d" : "#78350f",
      fontSize: "14px",
      fontWeight: "700",
      boxShadow: `inset 0 0 0 2px ${isRed ? "#b91c1c" : "#b45309"}`,
    });
    const label = document.createElement("div");
    const imageType = result.qr?.found ? "Mã QR" : "Ảnh";
    label.textContent = isRed
      ? imageType + " nguy hiểm – đừng làm theo"
      : imageType + " đáng ngờ – hãy xác minh";
    const btn = buildActionButton("Xem giải thích", result.level, () => {
      const captured = captureImageSync(img);
      sendRuntimeMessage({
        type: "AUTOWATCH_OPEN_EXPLANATION",
        result,
        imageBase64: captured.imageBase64 || "",
        isSingle: true,
      });
    });
    bar.append(label, btn);
    addQrInfoButton(bar, img, result);
  }

  function flushImageQueue() {
    if (!autowatchEnabled || !autoScanImagesEnabled || imageInFlight || pendingImageQueue.length === 0) {
      return;
    }
    const item = pendingImageQueue.shift();
    if (!item || !item.img.isConnected) {
      flushImageQueue();
      return;
    }
    if (!isContentImage(item.img) || item.key !== getImageKey(item.img)) {
      flushImageQueue();
      return;
    }
    const captured = captureImageSync(item.img);
    if (!captured) {
      flushImageQueue();
      return;
    }
    imageInFlight = true;
    activeImageRequest = item;
    const reqEpoch = chatEpoch;
    const pendingBubble = showQrBubble(item.img, null, { automatic: true });

    sendRuntimeMessage(
      { type: "AUTOWATCH_ANALYZE_IMAGE", ...captured, commit: false },
      (response) => {
        imageInFlight = false;
        activeImageRequest = null;
        const current = autowatchEnabled && autoScanImagesEnabled &&
          reqEpoch === chatEpoch && item.img.isConnected &&
          item.key === getImageKey(item.img) && isContentImage(item.img);
        if (current) {
          if (!response?.ok || !response.result) {
            renderManualImageButton(item.img);
            if (pendingBubble.isConnected) showQrBubble(item.img, { error: true });
          } else {
            rememberCache(imageCache, item.key, response.result);
            applyImageAnalysisDecoration(item.img, response.result);
            if (pendingBubble.isConnected) showQrBubble(item.img, response.result);
            if (response.result.level !== "GREEN") {
              sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result: response.result });
            }
          }
        } else if (pendingBubble.isConnected) {
          closeQrBubble(item.img);
        }
        if (pendingImageQueue.length > 0) setTimeout(flushImageQueue, 400);
      },
    );
  }

  function handleReadyImage(img) {
    if (!autowatchEnabled || !isContentImage(img)) return;
    const key = getImageKey(img);
    const cached = key ? imageCache.get(key) : null;
    if (cached) {
      if (cached.qr?.found) {
        applyImageAnalysisDecoration(img, cached);
        if (autoScanImagesEnabled) showQrBubble(img, cached, { automatic: true });
        return;
      }
      if (cached.level === "GREEN") {
        if (!autoScanImagesEnabled) renderManualImageButton(img);
        else clearImageDecoration(img);
      } else {
        applyImageAnalysisDecoration(img, cached);
        sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result: cached });
      }
      return;
    }

    if (!autoScanImagesEnabled) {
      renderManualImageButton(img);
      return;
    }

    if (activeImageRequest?.img === img && activeImageRequest.key === key) return;
    const queued = pendingImageQueue.find((item) => item.img === img);
    if (queued) {
      queued.key = key;
      return;
    }
    if (pendingImageQueue.length >= 4) {
      const dropped = pendingImageQueue.shift();
      if (dropped) renderManualImageButton(dropped.img);
    }
    applyImageAnalysisDecoration(img, null);
    pendingImageQueue.push({ img, key });
    flushImageQueue();
  }

  function inspectSingleImage(img, forceRefresh = false) {
    if (!autowatchEnabled || !(img instanceof HTMLImageElement) || isExcludedImage(img)) return;
    if (!imageLoadListeners.has(img)) {
      imageLoadListeners.add(img);
      img.addEventListener("load", () => {
        // Zalo can replace a placeholder or reuse the same URL for a sharper image.
        imageCache.delete(getImageKey(img));
        observedImages.delete(img);
        inspectSingleImage(img, true);
      });
    }
    if (!isContentImage(img)) return;
    const key = getImageKey(img);
    if (!forceRefresh && observedImages.get(img) === key) return;
    observedImages.set(img, key);
    handleReadyImage(img);
  }

  function inspectMessageImages(node, { forceRefresh = false } = {}) {
    if (!autowatchEnabled || !(node instanceof Element)) return;
    node.querySelectorAll("img").forEach((img) => inspectSingleImage(img, forceRefresh));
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
    const batchEpoch = chatEpoch;
    inFlight = true;
    lastRequestAt = Date.now();

    const applyItemResult = (item, result) => {
      rememberCache(resultCache, item.hash, result);
      if (result.level === "GREEN") {
        item.nodes.forEach(clearMessageStyle);
      } else {
        item.nodes.forEach((n) => attachMessageBadge(n, result, item.text, true));
      }
    };

    if (items.length === 1) {
      const [item] = items;
      sendRuntimeMessage(
        { type: "AUTOWATCH_ANALYZE", text: item.text, commit: false },
        (response) => {
          inFlight = false;
          if (!response?.ok || !response.result) {
            item.nodes.forEach(clearMessageStyle);
          } else {
            applyItemResult(item, response.result);
            if (batchEpoch === chatEpoch && response.result.level !== "GREEN" &&
                item.nodes.some((node) => !isMessageDismissed(node))) {
              sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result: response.result });
            }
          }
          if (pendingBatch.length > 0) scheduleFlush(200);
        },
      );
      return;
    }

    sendRuntimeMessage(
      {
        type: "AUTOWATCH_ANALYZE_BATCH",
        items: items.map((item, id) => ({ id, text: item.text })),
        commit: false,
      },
      (response) => {
        inFlight = false;
        if (!response?.ok || !Array.isArray(response.results)) {
          items.forEach((item) => item.nodes.forEach(clearMessageStyle));
          if (pendingBatch.length > 0) scheduleFlush(200);
          return;
        }
        const byId = new Map(response.results.map((r) => [r.id, r]));
        let topResult = null;
        items.forEach((item, id) => {
          const result = byId.get(id);
          if (!result) {
            item.nodes.forEach(clearMessageStyle);
            return;
          }
          applyItemResult(item, result);
          if (item.nodes.every(isMessageDismissed)) return;
          if (result.level === "RED") topResult = result;
          else if (result.level === "YELLOW" && topResult?.level !== "RED") topResult = result;
        });
        if (topResult && batchEpoch === chatEpoch) {
          sendRuntimeMessage({ type: "AUTOWATCH_RESTORE", result: topResult });
        }
        if (pendingBatch.length > 0) scheduleFlush(200);
      },
    );
  }

  function enqueueMessage(node) {
    if (!autowatchEnabled) return;
    inspectMessageImages(node);

    const text = extractMessageText(node);
    const entry = window.linkContext?.capture(node,text);
    if (entry?.urls.length || observedTextNodes.has(node)) return;
    observedTextNodes.add(node);
    if (isMessageDismissed(node)) return;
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
    });
    scheduleFlush();
  }

  function getContainerMessages() {
    return [...document.querySelectorAll(SELECTORS.messageItem)].filter((n) =>
      n.closest(SELECTORS.chatContainer),
    );
  }

  let stopNavigation;
  function startNavigation() {
    if (!stopNavigation && autowatchEnabled) {
      stopNavigation = window.linkNavigation?.start(node=>window.linkContext.capture(node,extractMessageText(node)));
    }
  }

  function scanRecentInContainer() {
    if (!autowatchEnabled) return;
    startNavigation();
    const all = getContainerMessages();
    all.slice(0, -RECENT_SCAN_COUNT).forEach((n) => {
      observedTextNodes.add(n);
    });
    all.slice(-RECENT_SCAN_COUNT).forEach(enqueueMessage);
  }

  function refreshImagesForModeChange() {
    closeQrBubble();
    while (pendingImageQueue.length > 0) {
      const item = pendingImageQueue.pop();
      if (item) clearImageDecoration(item.img);
    }
    if (!autowatchEnabled) {
      document
        .querySelectorAll(".antiscam-img-bar")
        .forEach((bar) => bar.remove());
      return;
    }
    const recent = getContainerMessages().slice(-RECENT_SCAN_COUNT);
    recent.forEach((node) => inspectMessageImages(node, { forceRefresh: true }));
  }

  function getChatKey() {
    const id = document.querySelector(SELECTORS.chatContainer)?.dataset?.chatId;
    if (id) return id;
    const titleEl = document.querySelector(HEADER_TITLE_SELECTOR);
    return titleEl?.textContent?.trim() || null;
  }

  function resetForChatSwitch(nextKey) {
    closeQrBubble();
    stopNavigation?.();
    stopNavigation = null;
    window.linkContext?.reset();
    currentChatKey = nextKey;
    startNavigation();
    chatEpoch += 1;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    while (pendingBatch.length > 0) {
      const item = pendingBatch.pop();
      if (item) item.nodes.forEach(clearMessageStyle);
    }
    while (pendingImageQueue.length > 0) {
      const item = pendingImageQueue.pop();
      if (item) clearImageDecoration(item.img);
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
        if (window.linkContext && mutation.type === "childList" && [...mutation.addedNodes,...mutation.removedNodes].every(
          n => n instanceof Element && n.matches(".antiscam-link,.antiscam-link-summary")
        )) continue;
        if (window.linkContext && (mutation.type !== "attributes" || mutation.attributeName === "href" ||
            mutation.attributeName?.startsWith("data-"))) {
          const target = mutation.target?.parentElement && (mutation.target instanceof Element ? mutation.target : mutation.target.parentElement);
          const parent = target?.closest(SELECTORS.messageItem);
          if (parent && !target.closest(".antiscam-link,.antiscam-link-summary")) {
            window.linkContext?.capture(parent,extractMessageText(parent));
          }
        }
        if (mutation.type === "attributes" && mutation.target instanceof HTMLImageElement) {
          const img = mutation.target;
          if (img.closest(SELECTORS.chatContainer) && img.closest(SELECTORS.messageItem)) {
            inspectSingleImage(img, true);
          }
          continue;
        }
        for (const added of mutation.addedNodes) {
          if (!(added instanceof Element)) continue;
          if (
            added.classList.contains("antiscam-qr-bubble") ||
            added.classList.contains("antiscam-img-bar") ||
            added.classList.contains("antiscam-dismiss-btn") ||
            added.classList.contains("antiscam-explain-btn")
          ) {
            continue;
          }
          if (added.tagName === "IMG") {
            const parentMsg = added.closest(SELECTORS.messageItem);
            if (parentMsg && parentMsg.closest(SELECTORS.chatContainer)) {
              inspectMessageImages(parentMsg);
            }
            continue;
          }
          const items = added.matches(SELECTORS.messageItem)
            ? [added]
            : [...added.querySelectorAll(SELECTORS.messageItem)];
          if (items.length === 0) {
            const parentMsg = added.closest(SELECTORS.messageItem);
            if (
              parentMsg &&
              parentMsg.closest(SELECTORS.chatContainer) &&
              added.querySelector("img")
            ) {
              inspectMessageImages(parentMsg);
            }
          }
          for (const item of items) {
            if (item.closest(SELECTORS.chatContainer)) {
              if (window.linkContext || !observedTextNodes.has(item)) {
                batch.push(item);
              } else {
                inspectMessageImages(item);
              }
            }
          }
        }
      }

      if (batch.length > 3) {
        batch
          .slice(0, -RECENT_SCAN_COUNT)
          .forEach((n) => observedTextNodes.add(n));
        batch.slice(-RECENT_SCAN_COUNT).forEach(enqueueMessage);
        return;
      }

      batch.forEach(enqueueMessage);
      if (switchedByHeader && batch.length === 0) {
        setTimeout(scanRecentInContainer, 150);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: ["src", "srcset", "sizes", "href", "data-url", "data-href", "data-sender-id",
        "data-message-id", "data-chat-id", "data-uid", "data-msg-id", "data-qid"],
    });
  }

  chrome.storage.local.get(
    { autowatchEnabled: false, autoScanImagesEnabled: false },
    (data) => {
      autowatchEnabled = Boolean(data.autowatchEnabled);
      autoScanImagesEnabled = Boolean(data.autoScanImagesEnabled);
      if (autowatchEnabled) scanRecentInContainer();
    },
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.autowatchEnabled) {
      autowatchEnabled = Boolean(changes.autowatchEnabled.newValue);
      if (autowatchEnabled) {
        observedImages = new WeakMap();
        scanRecentInContainer();
      } else {
        resetForChatSwitch(currentChatKey);
        refreshImagesForModeChange();
      }
    }
    if (changes.autoScanImagesEnabled) {
      autoScanImagesEnabled = Boolean(changes.autoScanImagesEnabled.newValue);
      refreshImagesForModeChange();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startObserver);
  } else {
    startObserver();
  }
})();
