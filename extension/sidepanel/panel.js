const API_BASE = "http://localhost:3000";
const API_KEY = "dev-local-key";
// shortcut: mock mode enabled until TV1 backend on port 3000 (/api/analyze) is ready
const USE_MOCK = true;

const FALLBACK_RELATIVE = { name: "Người thân", phone: "0900000000" };
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const LEVEL_META = {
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
    return showNotice("Chỉ hỗ trợ ảnh PNG, JPEG hoặc WebP.");
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES)
    return showNotice("Ảnh không hợp lệ hoặc vượt quá 10 MB.");
  const reader = new FileReader();
  reader.onload = () => {
    setImagePreview(String(reader.result));
    showNotice("");
  };
  reader.onerror = () => showNotice("Không đọc được file ảnh.");
  reader.readAsDataURL(file);
}

async function api(path, body, timeoutMs = 20000) {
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
  if (!sms || sms.status === "not_needed") {
    box.hidden = true;
    box.textContent = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = "";
  if (sms.status === "sent") {
    box.textContent = `Đã gửi tin nhắn báo cho ${sms.recipients || 1} người thân.`;
    return;
  }
  const tel = document.createElement("a");
  tel.href = `tel:${FALLBACK_RELATIVE.phone}`;
  tel.textContent = FALLBACK_RELATIVE.phone;
  box.append(
    `Chưa báo được cho người thân – hãy gọi: ${FALLBACK_RELATIVE.name} `,
    tel,
  );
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
  const level = LEVEL_META[result.level] ? result.level : "YELLOW";
  const meta = LEVEL_META[level];
  const headline =
    level === "GREEN" ? meta.headline : result.headline || meta.headline;

  $("result-section").hidden = false;
  $("result-banner").className = `result-banner level-${level}`;
  $("result-source-tag").hidden = result.source !== "autowatch";
  $("result-headline").textContent = `${meta.icon} ${headline}`;
  $("result-disclaimer").hidden = level !== "GREEN";

  renderSmsStatus(result.sms);

  const qrRows = result.qr?.found
    ? [
        result.qr.bank && `Ngân hàng: ${result.qr.bank}`,
        result.qr.account && `Số tài khoản: ${result.qr.account}`,
        result.qr.amount && `Số tiền: ${result.qr.amount} đồng`,
        result.qr.message && `Nội dung: ${result.qr.message}`,
      ].filter(Boolean)
    : [];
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
}

function buildMockResult(payload) {
  const raw = `${payload.text || ""} ${payload.url || ""}`.toLowerCase();
  if (
    /(xacminh|vietcombank|vneid|cong an|công an|otp|\.top|\.xyz)/i.test(raw)
  ) {
    return {
      requestId: `mock-${Date.now()}`,
      level: "RED",
      headline: LEVEL_META.RED.headline,
      reasons: [
        {
          code: "URL_BRAND_IN_SUBDOMAIN",
          severity: "critical",
          title: "Đường link hoặc nội dung có dấu hiệu giả mạo tổ chức uy tín",
          evidence: (payload.url || payload.text || "").slice(0, 120),
        },
      ],
      advice: [
        "Không bấm vào đường link và không cài thêm ứng dụng lạ.",
        "Không đọc mã OTP hay chuyển tiền theo yêu cầu.",
        "Gọi điện trực tiếp cho người thân để kiểm tra.",
      ],
      citations: [
        {
          title: "Cảnh báo thủ đoạn giả mạo ngân hàng",
          source: "NCSC Việt Nam",
          url: "https://khonggianmang.vn",
        },
      ],
      qr: null,
      sms: { triggered: true, status: "sent", recipients: 1 },
    };
  }
  if (
    payload.imageBase64 ||
    /(chuyển khoản|biên lai|stk|số tài khoản|nhận thưởng|trả tiền)/i.test(raw)
  ) {
    return {
      requestId: `mock-${Date.now()}`,
      level: "YELLOW",
      headline: LEVEL_META.YELLOW.headline,
      reasons: [
        {
          code: "RECEIPT_UNVERIFIABLE",
          severity: "warning",
          title:
            "Ảnh biên lai hoặc tin nhắn chuyển tiền không thể tự chứng minh tiền đã về",
          evidence: "Cần mở trực tiếp app ngân hàng để kiểm tra số dư.",
        },
      ],
      advice: [
        "Kiểm tra số dư trực tiếp trên ứng dụng ngân hàng của bạn.",
        "Gọi điện thoại trực tiếp cho người gửi để xác nhận.",
      ],
      citations: [],
      qr: null,
      sms: { triggered: false, status: "not_needed", recipients: 0 },
    };
  }
  return {
    requestId: `mock-${Date.now()}`,
    level: "GREEN",
    headline: LEVEL_META.GREEN.headline,
    reasons: [],
    advice: [
      "Vẫn nên cảnh giác nếu có yêu cầu chuyển tiền hoặc cung cấp mã OTP.",
    ],
    citations: [],
    qr: null,
    sms: { triggered: false, status: "not_needed", recipients: 0 },
  };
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
    source: "sidepanel",
    ...(text && { text }),
    ...(url && { url }),
    ...(imageBase64 && { imageBase64 }),
  };
  try {
    const result = USE_MOCK
      ? await new Promise((r) =>
          setTimeout(() => r(buildMockResult(body)), 350),
        )
      : await api("/api/analyze", body);
    renderResult(result);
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

async function sendManualAlert() {
  if (!currentResult?.requestId) return;
  $("alert-family-btn").disabled = true;
  try {
    const sms = USE_MOCK
      ? { triggered: true, status: "sent", recipients: 1 }
      : await api("/api/alert", { requestId: currentResult.requestId, confirmed: true }, 12000);
    renderSmsStatus(sms);
  } catch {
    renderSmsStatus({ status: "failed" });
  } finally {
    $("alert-family-btn").disabled = false;
  }
}

async function pollHealth() {
  const srv = $("status-server");
  const sms = $("status-sms");
  if (USE_MOCK) {
    $("mock-badge").hidden = false;
    srv.textContent = "Máy chủ: Chế độ thử";
    srv.className = "status-pill status-warn";
    sms.textContent = "Báo tin: Sẵn sàng (thử)";
    sms.className = "status-pill status-warn";
    return;
  }
  try {
    const data = await api("/api/health", null, 4000);
    srv.textContent = data.ok ? "Máy chủ: Sẵn sàng" : "Máy chủ: Có lỗi";
    srv.className = `status-pill ${data.ok ? "status-ok" : "status-error"}`;
    sms.textContent =
      data.device === "online" ? "Báo tin: Sẵn sàng" : "Báo tin: Ngoại tuyến";
    sms.className = `status-pill ${data.device === "online" ? "status-ok" : "status-warn"}`;
  } catch {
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
  await runAnalyze(pending);
}

async function init() {
  const { autowatchEnabled } = await chrome.storage.local.get({
    autowatchEnabled: true,
  });
  $("autowatch-toggle").checked = Boolean(autowatchEnabled);
  $("autowatch-toggle").addEventListener("change", (e) =>
    chrome.storage.local.set({ autowatchEnabled: e.target.checked }),
  );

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
    if (area !== "session") return;
    if (changes.pendingCheck?.newValue)
      consumePendingCheck(changes.pendingCheck.newValue);
    if (changes.latestAutowatchResult?.newValue)
      renderResult(changes.latestAutowatchResult.newValue);
  });

  const session = await chrome.storage.session.get([
    "pendingCheck",
    "latestAutowatchResult",
  ]);
  if (session.pendingCheck) await consumePendingCheck(session.pendingCheck);
  else if (session.latestAutowatchResult)
    renderResult(session.latestAutowatchResult);

  await pollHealth();
  setInterval(pollHealth, 15000);
}

init();
