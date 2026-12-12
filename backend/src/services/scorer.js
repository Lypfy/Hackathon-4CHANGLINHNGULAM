import { listTextRules } from "./db.js";
// @ts-check

/** @typedef {import("../types/analysis.js").Reason} Reason */
/** @typedef {import("../types/analysis.js").Level} Level */

/** @param {string} value */
function normalizeText(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

/** @param {string} text */
export function activeClauses(text) {
  // Find independent demands before applying the scope of a warning or denial.
  // Credential lists ("OTP, mật khẩu") remain together.
  const sentences = text.toLowerCase().normalize("NFC").split(
    /[.!?;\n]+|\s+(?:nhưng|nhung|tuy nhiên|tuy nhien|hãy)\s+|,\s*(?=(?:(?:mai|ngày mai|ngay mai|bây giờ|bay gio|sau đó|sau do|giờ|gio|chỉ|chi|còn|con|nhớ|nho|bạn|ban|anh|chị|em|mình|minh)\s+){0,3}(?:gửi|gui|chuyển|chuyen|cung cấp|cung cap|chia sẻ|chia se|đọc|doc|hãy|hay|đừng|dung|không|khong)\s)/u,
  );
  const clauses = sentences.flatMap(sentence => {
    const normalized = normalizeText(sentence).trim();
    const educational = /^(?:bai hoc|kien thuc|huong dan|canh bao|luu y|vi du)\b.*\bla (?:dau hieu|thu doan|hanh vi) (?:lua dao|dang ngo)\s*$/.test(normalized);
    const reported = /^(?:canh bao\s*:\s*)?(?:ke gian|doi tuong(?: lua dao)?|bon lua dao)\s+(?:thuong\s+)?(?:yeu cau|doi|ep|bat|du do)\b/.test(normalized);
    const denied = /^(?:(?:toi|chung toi|minh|em|anh|chi)\s+)?khong\s+(?:he\s+)?(?:yeu cau|de nghi|bat|nho)\b/.test(normalized);
    if (educational || reported || denied) return [];
    return sentence.split(/\s+hay\s+|\s+(?:và|va|rồi|roi|sau đó|sau do)\s+(?=(?:gửi|gui|chuyển|chuyen|cung cấp|cung cap|đừng|dung|không|khong)\s)/u);
  });
  return clauses.filter(original => {
    const clause = normalizeText(original).trim();
    const definition = /^(?:ma\s+)?(?:otp|mat khau)\s+(?:la gi|nghia la gi)(?:\s+(?:vay|the|nhi))?$/.test(clause);
    const changedPassword = /^(?:(?:toi|minh|em|con|anh|chi|me|bo)\s+)?(?:da\s+)?doi mat khau\s+(?:xong roi|xong|roi)(?:\s+nhe)?$/.test(clause);
    if (definition || changedPassword) return false;

    const protective = /\b(?:dung|cho|khong(?:\s+(?:nen|duoc|can|bao gio))?)\s+(?:gui|cung cap|chia se|tiet lo|dua|doc|chuyen(?: khoan| tien)?|dat coc)\b/.exec(clause);
    if (!protective) return true;
    // A condition before the reminder differs from "không gửi OTP thì bị khóa".
    const following = clause.slice(protective.index + protective[0].length).split(/\b(?:vi|keo|boi vi)\b/)[0];
    return /\b(?:thi|se bi)\b/.test(following);
  });
}

/** @param {string} text
 * @param {typeof listTextRules} [loadRules]
 * @returns {Promise<import('../types/scan.js').ScanResult>}
 */
export async function assess(text, loadRules = listTextRules) {
  let rules;
  try {
    rules = await loadRules();
    if (!rules.length) throw new Error("No active text rules");
  } catch {
    return {
      risk: "yellow",
      signals: ["Chưa đọc được luật quét văn bản từ cơ sở dữ liệu."],
      action: "Hãy xác minh nội dung qua kênh chính thức.",
    };
  }
  const clauses = activeClauses(text);
  const matchedRules = rules
    .filter(({ phrases }) => phrases.some(phrase => {
      return clauses.some(clause => {
        // Keep Vietnamese accents to distinguish "gặp" from "gấp".
        const words = phrase.toLowerCase().normalize("NFC").split(/\s+/).map(word => {
          const variants = [...new Set([word, normalizeText(word)])];
          return `(?:${variants.map(value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`;
        });
        const keyword = new RegExp(`(?:^|[^\\p{L}\\p{N}])${words.join("\\s+")}(?=$|[^\\p{L}\\p{N}])`, "u");
        return keyword.test(clause);
      });
    }));
  // Urgency is supporting evidence, not a standalone scam signal.
  const hasPrimarySignal = matchedRules.some(rule => rule.id !== "TEXT_URGENCY");
  const signals = matchedRules
    .filter(rule => rule.id !== "TEXT_URGENCY" || hasPrimarySignal)
    .map(({ message }) => message);

  if (signals.length >= 2) {
    return {
      risk: "red",
      signals,
      action: "Tạm dừng thao tác và gọi người thân hoặc bên liên quan qua số bạn đã biết.",
    };
  }
  if (signals.length) {
    return {
      risk: "yellow",
      signals,
      action: "Kiểm tra thêm thông tin người gửi và nội dung yêu cầu.",
    };
  }
  return {
    risk: "green",
    signals,
    action: "Chưa thấy dấu hiệu từ các luật hiện có. Hãy xác minh yêu cầu bất thường.",
  };
}

const severityRank = { info: 0, warning: 1, critical: 2 };
const messages = {
  RED: {
    headline: "Nguy hiểm – đừng làm theo",
    action: "Dừng thao tác. Hãy liên hệ người thân hoặc đơn vị liên quan qua số bạn đã biết.",
  },
  YELLOW: {
    headline: "Đáng ngờ hoặc chưa đủ thông tin – hãy xác minh",
    action: "Xác minh qua kênh chính thức trước khi tiếp tục.",
  },
  GREEN: {
    headline: "Chưa thấy dấu hiệu lừa đảo",
    action: "Kết quả không đảm bảo 100%",
  },
};
const receiptAdvice = "Kiểm tra trực tiếp trong ứng dụng ngân hàng để xác nhận tiền đã về.";

/** @param {import("../types/analysis.js").BlacklistHit} hit @returns {Reason} */
function blacklistReason(hit) {
  if ("code" in hit) return { ...hit, severity: "critical" };
  const labels = { domain: "Tên miền", phone: "Số điện thoại", account: "Số tài khoản" };
  const value = hit.value.trim();
  const evidence = hit.type === "domain" ? value : `****${value.length > 4 ? value.slice(-4) : ""}`;
  return {
    code: `BLACKLIST_${hit.type.toUpperCase()}`,
    severity: "critical",
    message: `${labels[hit.type]} trùng với danh sách chặn.`,
    evidence,
  };
}

/** @param {Reason[]} reasons */
function uniqueReasons(reasons) {
  /** @type {Map<string, Reason>} */
  const unique = new Map();
  for (const reason of reasons) {
    const key = JSON.stringify([reason.code, reason.evidence ?? ""]);
    const previous = unique.get(key);
    if (!previous || severityRank[reason.severity] > severityRank[previous.severity]) {
      unique.set(key, reason);
    }
  }
  return [...unique.values()];
}

/**
 * @param {import("../types/analysis.js").ScoreInput} input
 * @returns {import("../types/analysis.js").ScoreResult}
 */
export function score({ urlReports = [], qrReport, aiReport, scenarios = [], blacklistHits = [], coverage = {}, source }) {
  const verdict = aiReport?.level ?? aiReport?.risk?.toUpperCase();
  const aiAvailable = coverage.ai === "ok" && (verdict === "RED" || verdict === "YELLOW" || verdict === "GREEN");
  const confidence = aiReport?.confidence;
  const threshold = source === "autowatch" ? 0.85 : 0.70;
  const aiRed = aiAvailable && verdict === "RED" &&
    typeof confidence === "number" && confidence >= threshold && confidence <= 1;
  const isReceipt = aiReport?.isReceipt === true;

  /** @type {Reason[]} */
  const signals = [
    ...urlReports.flatMap(report => report.reasons),
    ...(qrReport?.reasons ?? []),
    ...blacklistHits.map(blacklistReason),
  ];
  if (!aiAvailable) {
    signals.push({ code: "AI_UNAVAILABLE", severity: "warning", message: "Chưa có kết quả phân tích AI." });
  } else if (aiRed) {
    signals.push({ code: "AI_HIGH_RISK", severity: "info", message: "AI đánh giá rủi ro cao và đạt ngưỡng tin cậy." });
  } else if (verdict === "RED" || verdict === "YELLOW") {
    signals.push({ code: "AI_REVIEW_NEEDED", severity: "warning", message: "AI phát hiện dấu hiệu cần xác minh thêm." });
  }
  if (coverage.url === "error") {
    signals.push({ code: "URL_UNAVAILABLE", severity: "warning", message: "Chưa hoàn tất kiểm tra đường link." });
  }
  if (coverage.blacklist === "error") {
    signals.push({ code: "BLACKLIST_UNAVAILABLE", severity: "warning", message: "Chưa tra được danh sách chặn." });
  }
  if (coverage.qr === "error") {
    signals.push({ code: "QR_UNAVAILABLE", severity: "warning", message: "Chưa hoàn tất kiểm tra mã QR." });
  }
  if (isReceipt) {
    signals.push({ code: "RECEIPT_UNVERIFIABLE", severity: "warning", message: "Ảnh biên lai không chứng minh tiền đã về." });
  }

  const reasons = uniqueReasons(signals);
  /** @type {Level} */
  let level = "GREEN";
  if (reasons.some(reason => reason.severity === "critical") || aiRed) {
    level = "RED";
  } else if (reasons.some(reason => reason.severity === "warning")) {
    level = "YELLOW";
  }

  const { headline, action } = messages[level];
  const scenario = aiAvailable && scenarios.find(row => row.id === aiReport?.scenarioId);
  return {
    level,
    headline,
    reasons,
    advice: isReceipt ? [action, receiptAdvice] : [action],
    scenario: scenario ? { id: scenario.id, name: scenario.name } : null,
    speechText: `${headline}. ${action.replace(/\.$/, "")}.`,
  };
}
