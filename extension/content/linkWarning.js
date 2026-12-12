(() => {
  const labels = {
    PENDING: "Đang kiểm tra…", UNKNOWN: "Chưa thể xác minh",
    YELLOW: "Đường link đáng nghi", RED: "Có dấu hiệu lừa đảo",
  };
  const colors = {RED:"#af2020", YELLOW:"#855000", UNKNOWN:"#475569", PENDING:"#1759a4"};
  const reasons = {
    AMBIGUOUS_REQUEST:"Tin nhắn yêu cầu thông tin nhạy cảm nhưng chưa rõ đường link nào liên quan.",
    GOOGLE_HIT:"Google Safe Browsing ghi nhận nguy cơ ở địa chỉ này.",
    URL_BLACKLIST:"Địa chỉ thuộc danh sách cảnh báo.",
    OTP_REQUEST:"Có yêu cầu cung cấp mã OTP.",
    PASSWORD_REQUEST:"Có yêu cầu cung cấp mật khẩu.",
    BRAND_MISMATCH:"Tên miền không khớp với tổ chức được nhắc tới.",
    LOGIN_REQUEST:"Có yêu cầu đăng nhập.",
    AI_SUSPICION:"Tin nhắn có dấu hiệu dụ dỗ cần kiểm tra thêm.",
    URL_SHORTENER:"Link rút gọn đang ẩn địa chỉ đích.",
    URL_TYPOSQUAT:"Tên miền gần giống thương hiệu khác.",
    URL_BRAND_IN_SUBDOMAIN:"Địa chỉ có dấu hiệu mạo danh thương hiệu.",
    URL_PUNYCODE:"Ký tự trong tên miền có thể gây nhầm lẫn.",
    URL_IP_HOST:"Địa chỉ dùng IP thay cho tên miền.",
    URL_USERINFO:"Địa chỉ chứa thông tin trước tên máy chủ.",
    URL_RISKY_TLD:"Đuôi tên miền cần kiểm tra thêm.",
    URL_NO_HTTPS:"Kết nối không dùng HTTPS.",
    URL_NEW_DOMAIN:"Tên miền mới đăng ký.",
  };
  const sources = {ai:"phân tích AI", google:"Google Safe Browsing", local:"danh mục nội bộ",
    context:"ngữ cảnh người gửi", backend:"máy chủ kiểm tra", target:"địa chỉ đích"};
  const advisory = {title:"Advisory provided by Google",url:"https://developers.google.com/safe-browsing/v4/advisory"};
  function describe(view) {
    const {signals, missing, level} = view;
    const details = signals.map(s => reasons[s]).filter(Boolean);
    if (missing.length) details.push("Chưa kiểm tra được " + missing.map(s=>sources[s]).join(", ") + ".");
    return {
      headline: labels[level],
      reasons: details,
      advice: signals.includes("URL_SHORTENER")
        ? ["Hãy yêu cầu người gửi cung cấp đường link đầy đủ."]
        : ["Không nhập mật khẩu, mã OTP hay tải ứng dụng lạ. Hãy kiểm tra qua kênh chính thức."],
      citations: signals.includes("GOOGLE_HIT") ? [advisory] : [],
    };
  }

  function element(tag, textContent) {
    return Object.assign(document.createElement(tag), {textContent});
  }

  function badge(anchor, view, details) {
    if (anchor.nextElementSibling?.classList.contains("antiscam-link")) anchor.nextElementSibling.remove();
    if (view.level === "GREEN") return;
    const button = element("button", "🛡 " + labels[view.level]);
    button.className = "antiscam-link";
    button.type = "button";
    button.style.cssText = "border:1px solid;border-radius:8px;font:600 13px/1.5 system-ui;background:white;cursor:pointer;margin:3px;padding:3px 7px;color:"+colors[view.level];
    button.disabled = view.level === "PENDING";
    button.onclick = e => { e.stopPropagation(); e.preventDefault(); details(); };
    anchor.after(button);
  }

  function show(view, actions) {
    const previous = document.activeElement;
    const host = element("div","");
    const root = host.attachShadow({mode:"closed"});
    const dialog = element("dialog","");
    root.append(element("style",`
      dialog{box-sizing:border-box;width:min(440px,94vw);max-height:90vh;overflow:auto;padding:25px;border:0;
        border-radius:20px;background:white;color:#233347;font:17px/1.5 system-ui;overflow-wrap:anywhere}
      dialog::backdrop{background:#10192db0}
      h2{margin:6px 0;font-size:23px;color:${colors[view.level]}}
      strong{display:block;background:#f0f4f9;padding:9px;border-radius:8px}
      summary{cursor:pointer;color:#145398;font-weight:600}
      button{width:100%;padding:11px;margin-top:9px;border-radius:10px;border:1px solid #d3dae5;
        font:600 16px system-ui;cursor:pointer;background:white;color:#163b68}
      button:first-of-type{background:#135c55;color:white}
      button:disabled{background:#edf0f5;color:#536175;cursor:default}
      :focus-visible{outline:3px solid #288cf5;outline-offset:2px}
    `),dialog);
    document.body.append(host);
    const info = describe(view);
    const title = element("h2", info.headline);
    title.id = "title";
    dialog.ariaLabel = "AntiScam · " + info.headline;
    dialog.append(element("small","AntiScam · Zalo"), title, element("strong",view.domain));
    let timer, closed = false;
    function close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      host.remove();
      previous?.focus?.({preventScroll:true});
    }
    function button(text, action) {
      const b = element("button", text);
      b.onclick = () => {
        if (closed || b.disabled) return;
        close();
        action();
      };
      dialog.append(b);
      return b;
    }
    dialog.oncancel = e => { e.preventDefault(); close(); actions.cancel(); };
    if (view.level !== "PENDING") {
      const details = element("details","");
      details.append(element("summary",view.level === "UNKNOWN" ? "Vì sao chưa thể xác minh?" : "Tại sao đường link này nguy hiểm?"));
      for (const text of [...info.reasons,...view.quotes]) details.append(element("p",text));
      dialog.append(element("p",info.reasons[0] || info.headline),
        element("p","Nếu đây là trang giả mạo, bạn có thể bị mất tài khoản, lộ thông tin hoặc mất tiền."),
        details,element("p",info.advice[0]));
      if (info.citations.length) dialog.append(Object.assign(element("a",advisory.title),{
        href:advisory.url,target:"_blank",rel:"noopener noreferrer"}));
    }
    const cancel = button("Hủy thao tác",actions.cancel);
    if (view.level !== "PENDING") {
      button("Nhờ người thân xác minh",actions.family);
      if (!actions.proceed) dialog.append(element("p","Hãy yêu cầu người gửi cung cấp đường link đầy đủ."));
      const next = actions.proceed && button("Tiếp tục truy cập",actions.proceed);
      if (next && view.waitMs) {
        const until = performance.now() + view.waitMs;
        function tick() {
          const seconds = Math.ceil((until - performance.now()) / 1000);
          next.disabled = seconds > 0;
          next.textContent = "Tiếp tục truy cập" + (next.disabled ? " ("+seconds+"s)" : "");
          if (!next.disabled) clearInterval(timer);
        }
        timer = setInterval(tick,200);
        tick();
      }
    }
    dialog.showModal();
    cancel.focus();
    return close;
  }
  window.linkWarning = {badge,show,describe};
})();
