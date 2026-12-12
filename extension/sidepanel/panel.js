const { baseUrl: API_BASE, apiKey: API_KEY, maxImageBytes: MAX_IMAGE_BYTES } = globalThis.antiScamApi;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg"]);
const LEVEL_META = {
  UNKNOWN: {icon:"🛡️", headline:"Chưa thể xác minh"},
  RED: { icon: "⛔", headline: "Nguy hiểm – đừng làm theo" },
  YELLOW: {
    icon: "⚠️",
    headline: "Đáng ngờ hoặc chưa đủ thông tin – hãy xác minh",
  },
  GREEN: { icon: "ℹ️", headline: "Chưa thấy dấu hiệu lừa đảo" },
};

const $ = (id) => document.getElementById(id);
let currentImageBase64 = null;
let currentResult = null;
let isAnalyzing = false;
let pendingSms = null;
let isAlerting = false;
let recipientsSynced = false;
let recipientPhones = [];
let recipientsBusy = false;
let recipientsLoaded = false;

function showNotice(msg = "") {
  $("input-notice").textContent = msg;
  $("input-notice").hidden = !msg;
}

function setImagePreview(dataUri = null) {
  currentImageBase64 = dataUri;
  $("image-preview-row").hidden = !dataUri;
  if (dataUri) $("image-preview").src = dataUri;
  else $("image-preview").removeAttribute("src");
}

function loadImageFile(file) {
  if (!file) return;
  if (!ALLOWED_IMAGE_MIMES.has(file.type))
    return showNotice("Chỉ hỗ trợ ảnh PNG hoặc JPEG.");
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES)
    return showNotice("Ảnh không hợp lệ hoặc vượt quá 5 MB.");
  const reader = new FileReader();
  reader.onload = () => {
    setImagePreview(String(reader.result));
    showNotice("");
  };
  reader.onerror = () => showNotice("Không đọc được file ảnh.");
  reader.readAsDataURL(file);
}

async function api(path, body, timeoutMs = 40000) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Api-Key": API_KEY,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || `Lỗi máy chủ (${res.status})`);
  }
  return res.json();
}

function renderSmsStatus(sms) {
  const box = $("sms-status-box");
  box.replaceChildren();
  box.hidden = !sms || sms.status === "not_needed";
  if (box.hidden) return;
  if (sms.status === "sent" || sms.status === "delivered") {
    box.textContent = `Đã gửi tin nhắn báo cho ${sms.recipients || 1} người thân.`;
    return;
  }
  if (sms.status === "pending") {
    box.textContent = "Đã tiếp nhận yêu cầu. Đang chờ xác nhận gửi SMS.";
    return;
  }
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Sao chép cảnh báo";
  copy.addEventListener("click", async () => {
    const summary = [currentResult?.headline, ...(currentResult?.advice ?? [])].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      copy.textContent = "Đã sao chép cảnh báo";
    } catch {
      showNotice("Chưa sao chép được. Hãy đọc lại cảnh báo cho người thân.");
    }
  });
  const message = {
    timeout: "Chưa xác nhận được trạng thái SMS.",
    partial_success: "Một số người nhận chưa được xác nhận đã gửi.",
    duplicate: "Cảnh báo này vừa được yêu cầu gửi.",
    rate_limited: "Đã đạt giới hạn gửi cảnh báo. Hãy thử lại sau.",
  }[sms.status] || "Chưa báo được cho người thân.";
  box.append(message + " ", copy);
}

function renderList(secId, listId, items, fillFn) {
  const list = $(listId);
  list.innerHTML = "";
  const valid = Array.isArray(items) && items.length > 0;
  $(secId).hidden = !valid;
  if (!valid) return;
  for (const item of items) {
    const li = document.createElement("li");
    fillFn(li, item);
    list.appendChild(li);
  }
}

function renderResult(result) {
  currentResult = result;
  pendingSms = null;
  $("alert-family-btn").textContent = "HỎI NGƯỜI THÂN";
  const level = LEVEL_META[result.level] ? result.level : "YELLOW";
  const meta = LEVEL_META[level];
  const headline =
    level === "GREEN" ? meta.headline : result.headline || meta.headline;

  $("result-section").hidden = false;
  $("result-banner").className = `result-banner level-${level}`;
  $("result-source-tag").hidden = result.source !== "autowatch";
  $("result-source-tag").textContent = result.platform === "meta"
    ? "Tự phát hiện trên Facebook / Messenger"
    : "Tự phát hiện trên Zalo";
  $("result-headline").textContent = `${meta.icon} ${headline}`;
  $("result-disclaimer").hidden = level !== "GREEN";

  if (result.source === "autowatch" && result.focusExplanation) {
    $("check-input").value = result.analyzedText || "";
    setImagePreview(result.analyzedImage || null);
  }

  renderSmsStatus(result.sms);
  if (result.sms?.status === "pending" && result.requestId) {
    pendingSms = result.sms;
    $("alert-family-btn").textContent = "KIỂM TRA TRẠNG THÁI";
  }

  const qrRows = result.qr?.found
    ? [
        result.qr.bank
          ? `Ngân hàng: ${result.qr.bank}`
          : result.qr.bin && `Mã ngân hàng (BIN): ${result.qr.bin}. Chưa tra được tên ngân hàng.`,
        result.qr.account && `Số tài khoản: ${result.qr.account}`,
        result.qr.amount != null && `Số tiền: ${new Intl.NumberFormat("vi-VN").format(result.qr.amount)} đồng`,
        result.qr.message && `Nội dung: ${result.qr.message}`,
        result.qr.url && `Đường link trong QR: ${result.qr.url}`,
        !result.qr.valid && result.qr.bin && "Mã kiểm tra VietQR không hợp lệ. Hãy xác minh lại thông tin.",
      ].filter(Boolean)
    : result.coverage?.qr === "error"
      ? ["Chưa hoàn tất đọc mã QR. Hãy thử lại với ảnh rõ hơn."]
      : result.coverage?.qr === "ok"
        ? ["Chưa tìm thấy mã QR trong ảnh. Hãy chọn ảnh rõ, có đủ bốn góc của mã."]
        : [];
  if (result.qr?.found && qrRows.length === 0) {
    qrRows.push("Đã tìm thấy mã QR nhưng chưa đọc được thông tin ngân hàng.");
  }
  renderList("qr-section", "qr-list", qrRows, (li, row) => {
    li.textContent = row;
  });

  renderList("reasons-section", "reasons-list", result.reasons, (li, r) => {
    const title = document.createElement("strong");
    title.textContent = r.title || r.message || r.code || "Dấu hiệu cần chú ý";
    li.appendChild(title);
    if (r.evidence) {
      const ev = document.createElement("span");
      ev.className = "evidence-text";
      ev.textContent = r.evidence;
      li.appendChild(ev);
    }
  });

  renderList("advice-section", "advice-list", result.advice, (li, tip) => {
    li.textContent = tip;
  });

  renderList(
    "citations-section",
    "citations-list",
    result.citations,
    (li, c) => {
      li.append(`${c.source || "Nguồn tham khảo"}: `);
      if (c.url && /^https?:\/\//i.test(c.url)) {
        const a = Object.assign(document.createElement("a"), {
          href: c.url,
          target: "_blank",
          rel: "noopener noreferrer",
          textContent: c.title || c.url,
        });
        li.appendChild(a);
      } else li.append(c.title || "");
    },
  );

  if (result.focusExplanation) {
    const target = $("reasons-section").hidden
      ? $("result-section")
      : $("reasons-section");
    setTimeout(
      () => target.scrollIntoView({ behavior: "smooth", block: "start" }),
      80,
    );
  }
}

async function runAnalyze(payload = {}) {
  if (isAnalyzing) return;
  const text = (payload.text ?? $("check-input").value).trim();
  const url = payload.url ? String(payload.url).trim() : undefined;
  const imageBase64 = payload.imageBase64 ?? currentImageBase64;
  if (!text && !url && !imageBase64)
    return showNotice(
      "Hãy nhập tin nhắn, đường link hoặc dán ảnh trước khi kiểm tra.",
    );
  if (text.length > 5000)
    return showNotice("Nội dung dài quá 5000 ký tự, vui lòng cắt bớt.");

  showNotice("");
  isAnalyzing = true;
  $("analyze-btn").disabled = true;
  $("loading-section").hidden = false;

  const body = {
    source:
      payload.source === "contextmenu" || payload.source === "autowatch"
        ? payload.source
        : "sidepanel",
    ...(text && { text }),
    ...(url && { url }),
    ...(imageBase64 && { imageBase64 }),
  };
  try {
    const result = await api("/api/analyze", body);
    renderResult(
      payload.focusExplanation ? { ...result, focusExplanation: true } : result,
    );
  } catch (err) {
    showNotice(
      err instanceof Error
        ? err.message
        : "Không kiểm tra được, vui lòng thử lại.",
    );
  } finally {
    isAnalyzing = false;
    $("analyze-btn").disabled = false;
    $("loading-section").hidden = true;
  }
}

function confirmAlert(result) {
  const dialog = $("alert-confirmation");
  $("alert-confirmation-summary").textContent = [result.headline, result.scenario?.name].filter(Boolean).join(" · ");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "send"), { once: true });
  });
}

async function sendManualAlert() {
  if (!currentResult?.requestId || isAlerting) return;
  const result = currentResult;
  const active = () => currentResult === result;
  const requestId = result.requestId;
  isAlerting = true;
  $("alert-family-btn").disabled = true;
  try {
    if (!pendingSms) {
      if (!await confirmAlert(result) || !active()) return;
      const sms = await api("/api/alert", { requestId, confirmed: true }, 12000);
      if (!active()) return;
      renderSmsStatus(sms);
      if (sms.status !== "pending") return;
      pendingSms = sms;
      $("alert-family-btn").textContent = "KIỂM TRA TRẠNG THÁI";
    }
    const status = await api(`/api/alert/${encodeURIComponent(requestId)}`, null, 12000);
    if (!active() || status.status === "unknown") return;
    renderSmsStatus({ ...pendingSms, ...status });
    if (status.status !== "pending") {
      pendingSms = null;
      $("alert-family-btn").textContent = "HỎI NGƯỜI THÂN";
    }
  } catch {
    if (active() && !pendingSms) {
      renderSmsStatus({ status: "failed" });
      showNotice("Không gửi được SMS. Hãy gọi trực tiếp cho người thân.");
    }
  } finally {
    isAlerting = false;
    $("alert-family-btn").disabled = false;
  }
}

function updateRecipientStatus(msg, isError = false) {
  const el = $("recipient-status");
  el.textContent = msg;
  el.style.color = isError ? "var(--red-text)" : "var(--muted)";
}

function renderRecipients() {
  const list = $("recipient-list");
  list.replaceChildren();
  for (const phone of recipientPhones) {
    const item = document.createElement("li");
    const number = document.createElement("span");
    number.textContent = phone;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary";
    remove.textContent = "Xóa";
    remove.setAttribute("aria-label", `Xóa số ${phone}`);
    remove.disabled = recipientsBusy || !recipientsLoaded;
    remove.addEventListener("click", () => saveRecipients(recipientPhones.filter(value => value !== phone)));
    item.append(number, remove);
    list.appendChild(item);
  }
  $("recipient-phones-input").disabled = recipientsBusy || !recipientsLoaded || recipientPhones.length >= 3;
  $("save-recipients-btn").disabled = $("recipient-phones-input").disabled;
}

async function syncRecipients(phones) {
  const data = await api("/api/settings/recipients", { phones }, 6000);
  await chrome.storage.local.set({ recipientPhonesInput: data.recipients.join(",") });
  recipientPhones = data.recipients;
  recipientsSynced = true;
  recipientsLoaded = true;
}

async function saveRecipients(phones) {
  if (recipientsBusy || !recipientsLoaded) return false;
  recipientsBusy = true;
  renderRecipients();
  try {
    await syncRecipients(phones);
    updateRecipientStatus(recipientPhones.length >= 3
      ? "Đã lưu đủ 3 số người thân."
      : recipientPhones.length ? "Đã lưu số người thân." : "Chưa có số người thân nhận SMS.");
    return true;
  } catch (err) {
    updateRecipientStatus(err instanceof Error ? err.message : "Không lưu được số điện thoại.", true);
    return false;
  } finally {
    recipientsBusy = false;
    renderRecipients();
    void pollHealth();
  }
}

async function addRecipient(event) {
  event.preventDefault();
  if (recipientsBusy || !recipientsLoaded) return;
  let phone = $("recipient-phones-input").value.trim().replace(/[\s().-]/g, "");
  if (/^0[35789]\d{8}$/.test(phone)) phone = "+84" + phone.slice(1);
  if (!/^\+84[35789]\d{8}$/.test(phone)) {
    updateRecipientStatus("Nhập số di động Việt Nam bắt đầu bằng 0 hoặc +84.", true);
    return;
  }
  if (recipientPhones.includes(phone)) {
    updateRecipientStatus("Số điện thoại này đã có trong danh sách.", true);
    return;
  }
  if (recipientPhones.length >= 3) return;
  if (await saveRecipients([...recipientPhones, phone])) $("recipient-phones-input").value = "";
  $("recipient-phones-input").focus();
}

async function loadInitialRecipients() {
  if (recipientsBusy) return;
  recipientsBusy = true;
  renderRecipients();
  try {
    const { recipientPhonesInput } = await chrome.storage.local.get("recipientPhonesInput");
    if (typeof recipientPhonesInput === "string") {
      recipientPhones = recipientPhonesInput.split(",").map(phone => phone.trim()).filter(Boolean);
      renderRecipients();
      await syncRecipients(recipientPhones);
    } else {
      const data = await api("/api/settings/recipients", null, 4000);
      recipientPhones = data.recipients;
      recipientsSynced = true;
      recipientsLoaded = true;
    }
    updateRecipientStatus(recipientPhones.length >= 3
      ? "Đã lưu đủ 3 số người thân."
      : recipientPhones.length ? "" : "Chưa có số người thân nhận SMS.");
  } catch {
    updateRecipientStatus("Chưa đồng bộ được số người thân. Đang chờ máy chủ.", true);
  } finally {
    recipientsBusy = false;
    renderRecipients();
  }
}

async function pollHealth() {
  const srv = $("status-server");
  const sms = $("status-sms");
  try {
    const data = await api("/api/health", null, 4000);
    srv.textContent = data.ok ? "Máy chủ: Sẵn sàng" : "Máy chủ: Có lỗi";
    srv.className = `status-pill ${data.ok ? "status-ok" : "status-error"}`;
    sms.textContent =
      data.device === "online" ? "Báo tin: Đã cấu hình" : "Báo tin: Chưa cấu hình";
    sms.className = `status-pill ${data.device === "online" ? "status-ok" : "status-warn"}`;
    if (data.ok && !recipientsSynced) {
      void loadInitialRecipients();
    }
  } catch {
    recipientsSynced = false;
    srv.textContent = "Máy chủ: Chưa kết nối";
    srv.className = "status-pill status-error";
    sms.textContent = "Báo tin: Chưa rõ";
    sms.className = "status-pill status-warn";
  }
}

async function consumePendingCheck(pending) {
  if (!pending) return;
  await chrome.storage.session.remove("pendingCheck");
  if (pending.notice) return showNotice(pending.notice);
  $("check-input").value = pending.text || pending.url || "";
  setImagePreview(pending.imageBase64 || null);
  await runAnalyze({ ...pending, source: pending.source || "contextmenu" });
}

async function consumeLinkView(view, action) {
  const info = window.linkWarning.describe(view);
  const result = {...info, level:view.level, requestId:view.requestId, sms:view.sms, source:"autowatch",
    headline:info.headline+" · "+view.domain, focusExplanation:true,
    reasons:[...info.reasons,...view.quotes].map(message=>({message}))};
  renderResult(result);
  if (action !== "family") return;
  if (!view.requestId) return showNotice("Chưa thể gửi SMS. Hãy gọi trực tiếp cho người thân.");
  if (!recipientsLoaded) await loadInitialRecipients();
  if (currentResult !== result) return;
  if (!recipientPhones.length) {
    showNotice("Hãy thêm số người thân để gửi tin nhắn.");
    $("recipient-settings").open = true;
    $("recipient-phones-input").focus();
    return;
  }
  if (!recipientsSynced) return showNotice("Chưa đồng bộ được số điện thoại. Hãy gọi trực tiếp.");
  await sendManualAlert();
}

let lastLinkId;
async function readPendingLink() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  const key = "pendingLinkView:"+tab?.id;
  const item = (await chrome.storage.session.get(key))[key];
  if (!item || item.id === lastLinkId) return false;
  lastLinkId = item.id;
  await chrome.storage.session.remove(key);
  if (Date.now() - item.time > 15000) return false;
  await consumeLinkView(item.view,item.action);
  return true;
}

async function init() {
  const metaDefaults = {metaAutowatchEnabled:true, metaAutoScanImagesEnabled:true};
  const metaSettings = await chrome.storage.local.get(metaDefaults);
  function syncMetaSettings() {
    $("meta-watch").checked = metaSettings.metaAutowatchEnabled;
    $("meta-images").checked = metaSettings.metaAutoScanImagesEnabled;
    $("meta-images").disabled = !metaSettings.metaAutowatchEnabled;
  }
  syncMetaSettings();
  for (const [id,key] of [["meta-watch","metaAutowatchEnabled"],["meta-images","metaAutoScanImagesEnabled"]]) {
    $(id).addEventListener("change", () => chrome.storage.local.set({[key]: $(id).checked}));
  }
  let selectedTab;
  let displayedMeta;
  async function syncTab(tabId) {
    selectedTab = tabId;
    if (displayedMeta && currentResult === displayedMeta) {
      currentResult = null;
      pendingSms = null;
      $("result-section").hidden = true;
    }
    displayedMeta = null;
    const key = "metaExplanation:" + tabId;
    const saved = await chrome.storage.session.get(key);
    if (selectedTab === tabId && saved[key]) {
      displayedMeta = saved[key];
      renderResult(displayedMeta);
    }
  }
  const currentWindow = await chrome.windows.getCurrent();
  chrome.tabs.onActivated.addListener(info => {
    if (info.windowId === currentWindow.id) syncTab(info.tabId);
  });
  const { autowatchEnabled, autoScanImagesEnabled, recipientPhonesInput } =
    await chrome.storage.local.get({
      autowatchEnabled: false,
      autoScanImagesEnabled: false,
      recipientPhonesInput: null,
    });
  $("autowatch-toggle").checked = Boolean(autowatchEnabled);
  $("autoscan-images-toggle").checked = Boolean(autoScanImagesEnabled);
  $("autoscan-images-toggle").disabled = !autowatchEnabled;
  if (typeof recipientPhonesInput === "string") {
    recipientPhones = recipientPhonesInput.split(",").map(phone => phone.trim()).filter(Boolean);
  }
  renderRecipients();

  $("autowatch-toggle").addEventListener("change", (e) => {
    const enabled = e.target.checked;
    $("autoscan-images-toggle").disabled = !enabled;
    chrome.storage.local.set({ autowatchEnabled: enabled });
  });
  $("autoscan-images-toggle").addEventListener("change", (e) =>
    chrome.storage.local.set({ autoScanImagesEnabled: e.target.checked }),
  );
  $("recipient-form").addEventListener("submit", addRecipient);

  $("analyze-btn").addEventListener("click", () => runAnalyze());
  $("alert-family-btn").addEventListener("click", sendManualAlert);
  $("clear-image-btn").addEventListener("click", () => setImagePreview(null));
  $("image-file-input").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    loadImageFile(file);
  });

  document.addEventListener("paste", (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) =>
      i.type.startsWith("image/"),
    );
    if (!item) return;
    e.preventDefault();
    loadImageFile(item.getAsFile());
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      for (const key of Object.keys(metaDefaults)) {
        if (key in changes) metaSettings[key] = changes[key].newValue ?? metaDefaults[key];
      }
      syncMetaSettings();
    }
    if (area !== "session") return;
    if (Object.keys(changes).some(k=>k.startsWith("pendingLinkView:") && changes[k].newValue)) void readPendingLink();
    const nextMeta = changes["metaExplanation:" + selectedTab]?.newValue;
    if (nextMeta) {
      displayedMeta = nextMeta;
      renderResult(nextMeta);
      return;
    }
    if (changes.pendingCheck?.newValue)
      consumePendingCheck(changes.pendingCheck.newValue);
    if ("latestAutowatchResult" in changes) {
      const next = changes.latestAutowatchResult.newValue;
      if (next) renderResult(next);
      else if (currentResult?.source === "autowatch") {
        currentResult = null;
        pendingSms = null;
        $("result-section").hidden = true;
      }
    }
  });

  const session = await chrome.storage.session.get([
    "pendingCheck",
    "latestAutowatchResult",
  ]);
  if (await readPendingLink() || lastLinkId) {
    // Keep a user-selected link ahead of background scan results.
  } else if (session.pendingCheck) await consumePendingCheck(session.pendingCheck);
  else if (session.latestAutowatchResult)
    renderResult(session.latestAutowatchResult);

  const [activeTab] = await chrome.tabs.query({active:true,windowId:currentWindow.id});
  if (activeTab) await syncTab(activeTab.id);
  await pollHealth();
  setInterval(pollHealth, 15000);
}

init();
