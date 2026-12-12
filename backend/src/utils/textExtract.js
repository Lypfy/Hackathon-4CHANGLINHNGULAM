const URL_PATTERN = /https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s<>"')\]}]*)?/gi;
const PHONE_PATTERN = /(?:\+?84|0)(?:[\s.-]?\d){8,10}\b/g;
const CUED_ACCOUNT_PATTERN = /(?:stk|số\s*tài\s*khoản|so\s*tai\s*khoan|tài\s*khoản|tai\s*khoan|\btk)\s*[:#-]?\s*(\d{6,19})\b/gi;
const ACCOUNT_PATTERN = /\b\d{8,19}\b/g;

export function removeDiacritics(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function extractUrls(text, limit = 3) {
  if (typeof text !== "string" || !text) return [];

  const seen = new Set();
  const urls = [];

  for (const raw of text.match(URL_PATTERN) ?? []) {
    const cleaned = raw.replace(/[.,;:!?)]+$/, "");
    if (!cleaned || seen.has(cleaned)) continue;

    seen.add(cleaned);
    urls.push(cleaned);
    if (urls.length >= limit) break;
  }

  return urls;
}

function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length >= 10 && digits.length <= 11) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith("0") && digits.length >= 9 && digits.length <= 11) {
    return digits;
  }
  return null;
}

export function extractPhonesAndAccounts(text) {
  if (typeof text !== "string" || !text) {
    return { phones: [], accounts: [] };
  }

  const phones = [];
  const phoneSet = new Set();

  const maskedText = text.replace(PHONE_PATTERN, match => {
    const normalized = normalizePhone(match);
    if (normalized && !phoneSet.has(normalized)) {
      phoneSet.add(normalized);
      phones.push(normalized);
    }
    return normalized ? " ".repeat(match.length) : match;
  });

  const withoutUrls = maskedText.replace(URL_PATTERN, match => " ".repeat(match.length));
  const accounts = [];
  const accountSet = new Set();

  const addAccount = digits => {
    if (!digits || phoneSet.has(digits) || accountSet.has(digits)) return;
    accountSet.add(digits);
    accounts.push(digits);
  };

  for (const match of withoutUrls.matchAll(CUED_ACCOUNT_PATTERN)) {
    addAccount(match[1]);
  }
  for (const digits of withoutUrls.match(ACCOUNT_PATTERN) ?? []) {
    addAccount(digits);
  }

  return { phones, accounts };
}
