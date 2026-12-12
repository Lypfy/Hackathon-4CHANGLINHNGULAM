// @ts-check
const high = new Set(["URL_BLACKLIST", "OTP_REQUEST", "PASSWORD_REQUEST"]);
const suspect = new Set(["AI_SUSPICION", "AMBIGUOUS_REQUEST", "BRAND_MISMATCH", "URL_TYPOSQUAT", "URL_BRAND_IN_SUBDOMAIN",
  "URL_PUNYCODE", "URL_IP_HOST", "URL_USERINFO", "URL_RISKY_TLD", "URL_NO_HTTPS"]);

/**
 * @param {import("../types/analysis.js").LinkEvidence} evidence
 * @returns {import("../types/analysis.js").LinkDecision}
 */
export function decideLink({url, signals, quotes, missing}) {
  missing = [...new Set(missing)];
  signals = [...new Set(signals)];
  /** @type {import("../types/analysis.js").LinkDecision["level"]} */
  let level = "GREEN";
  if (signals.some(s => high.has(s)) ||
      (signals.includes("BRAND_MISMATCH") && signals.includes("LOGIN_REQUEST"))) {
    level = "RED";
  } else if (signals.includes("URL_SHORTENER") || missing.length >= 2) {
    level = "UNKNOWN";
  } else if (missing.some(source => source !== "context") || signals.some(s => suspect.has(s))) {
    level = "YELLOW";
  }
  return {url, signals, quotes, missing, level, waitMs: level === "RED" || level === "UNKNOWN" ? 10000 : 0};
}
