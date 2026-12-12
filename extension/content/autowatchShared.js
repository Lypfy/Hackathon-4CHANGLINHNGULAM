(() => {
  const MAX_IMG_CAPTURE_PX = 3000;

  const SENSITIVE_RE =
    /(otp|mật khẩu|mat khau|password|mã pin|ma pin|căn cước|can cuoc|cccd|cmnd|hộ chiếu|ho chieu|giấy tờ|giay to|sinh trắc|sinh trac|khuôn mặt|khuon mat|vneid|định danh|dinh danh|công an|cong an|tòa án|toa an|viện kiểm sát|vien kiem sat|thuế|nộp phạt|nop phat|bưu phẩm|buu pham|khóa tài khoản|khoa tai khoan|khóa thẻ|khoa the|ngân hàng|ngan hang|số dư|so du|chuyển khoản|chuyen khoan|chuyển tiền|chuyen tien|mượn tiền|muon tien|vay tiền|vay tien|trả tiền|tra tien|nạp thẻ|nap the|tài khoản|tai khoan|xác minh|xac minh|nhận thưởng|nhan thuong|trúng thưởng|trung thuong|hoa hồng|hoa hong|việc nhẹ|viec nhe|đầu tư|dau tu|cài app|cai app|mã qr|vietqr|biên lai|bien lai|gấp|khẩn|chuyen gap|can gap)/i;
  const ACTION_PROMPT_RE =
    /(gửi|gui|chụp|chup|đưa|dua|cung cấp|cung cap|bấm|bam|nhấp|nhap|truy cập|truy cap|vào link|vao link|quét|quet|đăng nhập|dang nhap|chuyển|chuyen|thanh toán|thanh toan|nộp|nop|đóng tiền|dong tien|hoàn tiền|hoan tien|nhận tiền|nhan tien|xác nhận|xac nhan|liên hệ|lien he|kết bạn|ket ban|tải|cài|cai|mở|mo|giúp|giup|làm hộ|lam ho|mượn|muon|vay)/i;
  const URL_RE =
    /(https?:\/\/[^\s]+|\b[a-z0-9-]+\.(com|vn|net|top|xyz|info|vip|club)(\.[a-z]{2,})?\b)/i;
  const PHONE_RE = /(?:\+84|0)(?:3|5|7|8|9)\d{8}\b/;
  const STK_RE =
    /(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)[^\d]{0,20}\d{8,19}\b|\b\d{8,19}[^\d]{0,20}(?:stk|số tài khoản|so tai khoan|ck|chuyển khoản|chuyen khoan)/i;
  const TRIVIAL_RE =
    /^(ok|oke|okay|dạ|da|ừ|ờ|uh|uhm|vâng|vang|alo|hi|hello|haha|hihi|hehe|cảm ơn|cam on|thank|thanks|ăn cơm chưa|an com chua|được rồi|duoc roi)[!.?~ ]*$/i;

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
    const normalized = text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
    const prizeOrDeposit = /dat coc|tien coc|dong phi|phi thu tuc|phi nhan (?:qua|thuong|xe)|nhan xe|trung.{0,35}(?:chiec|xe|giai|thuong)/.test(normalized);
    return hasDirectSignal(text) || prizeOrDeposit || (text.length >= 10 && ACTION_PROMPT_RE.test(text));
  }

  function buildActionButton(label, tone, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    const isRed = tone === "RED";
    const isNeutral = tone === "NEUTRAL";
    btn.textContent = label;
    Object.assign(btn.style, {
      display: "inline-block",
      marginTop: "6px",
      padding: "4px 10px",
      fontSize: "13px",
      fontWeight: "700",
      borderRadius: "6px",
      border: `1px solid ${isRed ? "#b91c1c" : isNeutral ? "#1d4ed8" : "#b45309"}`,
      backgroundColor: "#ffffff",
      color: isRed ? "#7f1d1d" : isNeutral ? "#1d4ed8" : "#78350f",
      cursor: "pointer",
    });
    btn.addEventListener("mousedown", (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(btn);
    });
    return btn;
  }

  function captureImageSync(img) {
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) return null;
    const src = img.currentSrc || img.src || "";
    try {
      const rawW = img.naturalWidth || img.width;
      const rawH = img.naturalHeight || img.height;
      if (rawW > 0 && rawH > 0) {
        const maxSide = Math.max(rawW, rawH);
        const scale = Math.min(1, MAX_IMG_CAPTURE_PX / maxSide, Math.sqrt(7_500_000 / (rawW * rawH)));
        const w = Math.max(1, Math.round(rawW * scale));
        const h = Math.max(1, Math.round(rawH * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let dataUri = canvas.toDataURL("image/png");
          if (dataUri.length > 6_800_000) dataUri = canvas.toDataURL("image/jpeg", 0.95);
          if (dataUri && dataUri.length <= 6_800_000) {
            return { imageBase64: dataUri, srcUrl: src };
          }
        }
      }
    } catch {
      // Cross-origin tainted canvas falls back to background service worker fetch.
    }
    return { srcUrl: src };
  }

  const qrBubbles = new Map();
  let dismissedQrImages = new WeakMap();

  function closeQrBubble(img) {
    if (img) {
      qrBubbles.get(img)?.close();
      qrBubbles.delete(img);
      return;
    }
    for (const entry of qrBubbles.values()) entry.close();
    qrBubbles.clear();
    dismissedQrImages = new WeakMap();
  }

  function showQrBubble(img, result, { automatic = false } = {}) {
    const imageKey = [img.currentSrc || img.src, img.naturalWidth, img.naturalHeight].join("|");
    if (automatic && dismissedQrImages.get(img) === imageKey) {
      return document.createElement("div");
    }
    if (!automatic) dismissedQrImages.delete(img);
    const previousStyle = qrBubbles.get(img)?.element.style;
    const previousPosition = previousStyle ? {
      top: previousStyle.top, left: previousStyle.left, width: previousStyle.width,
      display: previousStyle.display,
    } : {};
    closeQrBubble(img);
    const hasQr = Boolean(result?.qr?.found);
    const isImageResult = result && !result.error && !hasQr;
    const headingText = !result || result.error
      ? "Kiểm tra ảnh"
      : hasQr ? "Thông tin mã QR" : "Kết quả phân tích ảnh";
    const bubble = document.createElement("div");
    bubble.className = "antiscam-qr-bubble" + (isImageResult ? " antiscam-image-bubble" : "");
    bubble.setAttribute("role", "dialog");
    bubble.setAttribute("aria-label", headingText);
    Object.assign(bubble.style, {
      position: "fixed", zIndex: "2147483647", padding: "16px",
      boxSizing: "border-box", border: "1px solid #cbd5e1",
      borderRadius: "12px", background: "#ffffff", color: "#0f172a",
      boxShadow: "0 8px 28px #0003", font: "14px/1.5 Arial, sans-serif",
      overflowWrap: "anywhere", overflowY: "auto", maxHeight: "70vh",
      ...previousPosition,
    });
    const heading = document.createElement("div");
    Object.assign(heading.style, { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" });
    const title = document.createElement("strong");
    title.textContent = headingText;
    const close = buildActionButton("Đóng", "NEUTRAL", () => {
      dismissedQrImages.set(img, imageKey);
      closeQrBubble(img);
    });
    heading.append(title, close);
    bubble.appendChild(heading);
    if (result && !result.error) {
      const levels = {
        RED: { text: "Nguy hiểm", color: "#991b1b", background: "#fef2f2", border: "#dc2626" },
        YELLOW: { text: "Đáng ngờ", color: "#92400e", background: "#fffbeb", border: "#d97706" },
        GREEN: { text: "An toàn", color: "#166534", background: "#f0fdf4", border: "#16a34a" },
      };
      const level = levels[result.level] || levels.YELLOW;
      const badge = document.createElement("div");
      badge.className = "antiscam-qr-status";
      badge.setAttribute("role", "status");
      badge.textContent = level.text;
      Object.assign(badge.style, {
        marginTop: "12px", padding: "8px 12px", borderRadius: "8px",
        fontWeight: "700", color: level.color, backgroundColor: level.background,
        border: `1px solid ${level.border}`,
      });
      bubble.style.borderColor = level.border;
      bubble.appendChild(badge);
      if (result.level === "GREEN" && !hasQr) {
        const note = document.createElement("p");
        note.textContent = "Chưa phát hiện dấu hiệu rủi ro trong dữ liệu đã kiểm tra. Kết quả không đảm bảo 100%.";
        Object.assign(note.style, { margin: "6px 0 0", fontSize: "12px", color: "#475569" });
        bubble.appendChild(note);
      }
    }
    if (isImageResult) {
      const appendDetail = (label, value) => {
        if (!value) return;
        const row = document.createElement("p");
        row.style.margin = "10px 0 0";
        const labelEl = document.createElement("strong");
        labelEl.textContent = label + ": ";
        const valueEl = document.createElement("span");
        valueEl.textContent = value;
        row.append(labelEl, valueEl);
        bubble.appendChild(row);
      };
      appendDetail("Nhận định", result.headline);
      appendDetail("Kịch bản", result.scenario?.name);
      for (const reason of result.reasons || []) {
        appendDetail("Lý do", reason.title || reason.message || reason.code);
        appendDetail("Chi tiết", reason.evidence);
      }
      for (const tip of result.advice || []) appendDetail("Khuyến nghị", tip);
    }
    const qr = result?.qr;
    const rows = qr?.found ? [
      ["Loại mã QR", qr.url ? "Đường link" : qr.bin || qr.accountFull || qr.account ? "Tài khoản ngân hàng (VietQR)" : qr.wifi ? "Kết nối Wi-Fi" : "Nội dung khác – chưa xác định mục đích"],
      ["Ngân hàng", qr.bank],
      ["Số tài khoản", qr.accountFull || qr.account],
      ["Người nhận", qr.bin || qr.accountFull || qr.account ? qr.recipientName || "Không có tên trong mã QR" : null],
      ["Số tiền", qr.amount != null ? new Intl.NumberFormat("vi-VN").format(qr.amount) + " đồng" : null],
      ["Nội dung", qr.message],
      ["URL", qr.url],
      ["Tên Wi-Fi", qr.wifi?.ssid],
      ["Bảo mật Wi-Fi", qr.wifi?.authentication],
    ].filter(([, value]) => value != null && value !== "") : [];
    for (const [label, value] of rows) {
      const row = document.createElement("div");
      row.style.marginTop = "10px";
      const labelEl = document.createElement("strong");
      labelEl.textContent = label + ": ";
      const valueEl = document.createElement("span");
      valueEl.textContent = value;
      row.append(labelEl, valueEl);
      bubble.appendChild(row);
    }
    if (hasQr) {
      const recommendation = document.createElement("p");
      const tip = qr.url
        ? "Kiểm tra đúng địa chỉ trước khi mở; không nhập mật khẩu, OTP hoặc chuyển tiền qua link lạ."
        : qr.bin || qr.accountFull || qr.account
          ? "Đối chiếu tên người nhận và ngân hàng trên ứng dụng ngân hàng trước khi chuyển tiền."
          : qr.wifi
            ? "Chỉ kết nối mạng Wi-Fi bạn biết và tin cậy."
            : "Xác minh nguồn gửi và nội dung mã trước khi thực hiện.";
      const label = document.createElement("strong");
      label.textContent = "Khuyến nghị: ";
      const value = document.createElement("span");
      value.textContent = tip;
      recommendation.append(label, value);
      bubble.appendChild(recommendation);
    }
    if (qr?.wifi?.password) {
      const row = document.createElement("div");
      row.style.marginTop = "10px";
      const value = document.createElement("span");
      value.textContent = "Mật khẩu Wi-Fi: •••••••• ";
      let visible = false;
      const toggle = buildActionButton("Hiện", "NEUTRAL", (btn) => {
        visible = !visible;
        value.textContent = "Mật khẩu Wi-Fi: " + (visible ? qr.wifi.password : "••••••••") + " ";
        btn.textContent = visible ? "Ẩn" : "Hiện";
        position();
      });
      row.append(value, toggle);
      bubble.appendChild(row);
    }
    const status = document.createElement("p");
    status.style.marginBottom = "0";
    status.textContent = !result
      ? "Đang quét ảnh / QR. Thông tin sẽ hiện tại đây khi có kết quả."
      : result.error
        ? "Quét ảnh chưa thành công. Hãy kiểm tra kết nối và bấm Kiểm tra ảnh / QR để thử lại."
        : !qr?.found
      ? result.coverage?.qr === "error"
        ? "Kết quả phân tích nội dung ảnh. Chưa hoàn tất kiểm tra mã QR."
        : "Chưa giải mã được QR trong ảnh này. Kết quả hiện tại chỉ dựa trên nội dung đọc được. Hãy thử ảnh gốc rõ nét và đủ bốn góc mã."
      : qr.bin && !qr.valid
        ? "Mã kiểm tra VietQR không hợp lệ. Hãy xác minh thông tin."
        : rows.length === 0
          ? "Đã tìm thấy QR nhưng chưa nhận diện được loại thông tin."
          : qr.bin && !qr.bank
            ? "Chưa tra được tên ngân hàng theo mã BIN."
            : "Kết quả được đọc từ mã QR.";
    if (!hasQr || (qr.bin && !qr.valid)) bubble.appendChild(status);

    function position() {
      if (!img.isConnected) return;
      const rect = img.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        // Keep the last visible position while Zalo scrolls or remounts images.
        return;
      }
      bubble.style.display = "block";
      const width = Math.min(340, window.innerWidth - 24);
      bubble.style.width = width + "px";
      const right = rect.right + 12;
      const left = right + width <= window.innerWidth - 12 ? right : rect.left - width - 12;
      bubble.style.left = Math.max(12, Math.min(left, window.innerWidth - width - 12)) + "px";
      bubble.style.top = Math.max(12, Math.min(rect.top, window.innerHeight - bubble.offsetHeight - 12)) + "px";
    }
    function onKey(event) {
      if (event.key === "Escape") closeQrBubble();
    }
    bubble.addEventListener("click", (event) => event.stopPropagation());
    document.body.appendChild(bubble);
    qrBubbles.set(img, {
      img,
      element: bubble,
      close() {
        bubble.remove();
        window.removeEventListener("scroll", position, true);
        window.removeEventListener("resize", position);
        document.removeEventListener("keydown", onKey);
      },
    });
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("keydown", onKey);
    position();
    return bubble;
  }

  function atChatBottom(row) {
    for (let el = row?.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      return el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
    }
    return false;
  }

  // Anchor on the newest ID so prepending history never fills empty slots.
  function createRecentWindow() {
    let ids = [];
    return (rows, key) => {
      const mounted = new Map(rows.map(row => [key(row), row]));
      const keys = [...mounted.keys()];
      const tail = keys.findLastIndex(id => ids.includes(id));
      if (!ids.length || (tail < 0 && atChatBottom(rows.at(-1)))) {
        ids = keys.slice(-10);
      } else if (tail >= 0 && tail < keys.length - 1) {
        ids = ids.slice(0,ids.indexOf(keys[tail])+1).concat(keys.slice(tail+1)).slice(-10);
      }
      return ids.map(id => mounted.get(id)).filter(Boolean);
    };
  }

  globalThis.autowatchShared = { createRecentWindow, passesLocalFilter, buildActionButton, captureImageSync, showQrBubble, closeQrBubble };
})();
