// @ts-check
import { isIP } from "node:net";
import { parse } from "tldts";
import { checkBlacklist, listBrands } from "./db.js";

const shorteners = ["bit.ly", "tinyurl.com", "t.co", "cutt.ly", "rebrand.ly", "is.gd", "t.ly", "shorturl.at", "s.id"];
const riskyTlds = new Set(["top", "xyz", "click", "zip", "mov", "work", "sbs", "cfd", "icu"]);
const sensitiveTokens = new Set(["xacminh", "login", "secure", "capnhat", "otp", "xacthuc"]);
const dayMs = 86400000;

/** @typedef {import("../types/analysis.js").Reason} Reason */
/** @typedef {{ url: string, domain: string | null, ageDays: number | null, reasons: Reason[] }} UrlReport */
/** @typedef {{ events?: { eventAction: string, eventDate: string }[] }} RdapRecord */
/** @typedef {{ brands?: Array<{name:string, officialDomains:string[], keywords:string[]}>, blacklistDomains?: Iterable<string>, rdapFetcher?: (domain: string, signal: AbortSignal) => Promise<RdapRecord | null> }} UrlContext */

/** @param {string} hostname @param {string} domain */
function matchesDomain(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** @param {string} left @param {string} right */
function withinTwoEdits(left, right) {
  if (left === right || Math.abs(left.length - right.length) > 2) return false;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const next = [row];
    for (let column = 1; column <= right.length; column++) {
      const substitution = left[row - 1] === right[column - 1] ? 0 : 1;
      next[column] = Math.min(previous[column] + 1, next[column - 1] + 1, previous[column - 1] + substitution);
    }
    previous = next;
  }
  return previous[right.length] <= 2;
}

/**
 * @param {string} domain
 * @param {AbortSignal} signal
 * @returns {Promise<RdapRecord | null>}
 */
async function fetchRdap(domain, signal) {
  const path = `/domain/${encodeURIComponent(domain)}`;
  const options = { signal, redirect: /** @type {const} */ ("manual"), headers: { Accept: "application/rdap+json" } };
  let response = await fetch(`https://rdap.org${path}`, options);
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && location) {
    // Follow only the bootstrap referral, never a second redirect from the registry.
    const registry = URL.parse(location);
    if (!registry || registry.protocol !== "https:" || registry.username || registry.password ||
        registry.port || isIP(registry.hostname.replace(/^\[|\]$/g, "")) ||
        !registry.hostname.includes(".") || !registry.pathname.endsWith(path)) return null;
    await response.body?.cancel();
    response = await fetch(registry, options);
  }
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  return response.json();
}

/** @param {string} domain @param {NonNullable<UrlContext["rdapFetcher"]>} rdapFetcher */
async function getAgeDays(domain, rdapFetcher) {
  try {
    const record = await rdapFetcher(domain, AbortSignal.timeout(3000));
    const registrations = Array.isArray(record?.events)
      ? record.events.filter(event => event?.eventAction === "registration") : [];
    const now = Date.now();
    const dates = registrations.map(event => Date.parse(event.eventDate)).filter(date => date <= now);
    return dates.length ? Math.floor((now - Math.min(...dates)) / dayMs) : null;
  } catch {
    return null;
  }
}

/** @param {string} rawUrl @param {UrlContext} [ctx] @returns {Promise<UrlReport>} */
export async function analyzeUrl(rawUrl, ctx = {}) {
  const url = URL.parse(rawUrl.trim());
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    return {
      url: rawUrl, domain: null, ageDays: null,
      reasons: [{ code: "URL_INVALID", severity: "warning", message: "Không đọc được địa chỉ HTTP hoặc HTTPS." }],
    };
  }
  const hostname = url.hostname.replace(/\.$/, "");
  const { domain, domainWithoutSuffix, isIcann, publicSuffix } = parse(hostname, {
    allowPrivateDomains: true, extractHostname: false,
  });
  const ip = isIP(hostname.replace(/^\[|\]$/g, "")) !== 0;
  const shortener = shorteners.some(name => matchesDomain(hostname, name));
  const tld = publicSuffix?.split(".").at(-1);
  const riskyTld = tld !== undefined && riskyTlds.has(tld);
  const [ageDays, brandList, blockedDomains] = await Promise.all([
    domain && isIcann && !ip && !shortener ? getAgeDays(domain, ctx.rdapFetcher ?? fetchRdap) : null,
    ctx.brands ?? listBrands().catch(() => null),
    ctx.blacklistDomains ?? checkBlacklist({ domains: [hostname] }).then(rows => rows.map(row => row.value)).catch(() => null),
  ]);
  const young = ageDays !== null && ageDays < 30;
  const tokens = hostname.split(/[.-]/);
  const sensitive = tokens.some(token => sensitiveTokens.has(token));

  const official = brandList?.find(brand => brand.officialDomains.some(name => matchesDomain(hostname, name)));
  const impersonated = official ? undefined : brandList?.find(brand => brand.keywords.some(keyword => {
    if (keyword.length < 4) return tokens.includes(keyword) && (young || riskyTld || sensitive);
    return hostname.includes(keyword);
  }));
  const typo = official || !domainWithoutSuffix || domainWithoutSuffix.length < 5 ? undefined
    : brandList?.find(brand => brand.keywords.some(keyword => keyword.length >= 5 && withinTwoEdits(domainWithoutSuffix, keyword)));

  /** @type {Reason[]} */
  const reasons = [];
  /** @param {string} code @param {Reason["severity"]} severity @param {string} message */
  const add = (code, severity, message) => reasons.push({ code, severity, message, evidence: hostname });
  if (!brandList?.length) add("BRANDS_UNAVAILABLE", "warning", "Chưa có danh mục thương hiệu để đối chiếu.");
  if (!blockedDomains) add("BLACKLIST_UNAVAILABLE", "warning", "Chưa tra được danh sách chặn.");
  if ([...(blockedDomains ?? [])].some(name =>
    matchesDomain(hostname, name.trim().toLowerCase().replace(/\.$/, "")))) {
    add("URL_BLACKLIST", "critical", "Tên miền có trong danh sách chặn.");
  }
  if (impersonated) add("URL_BRAND_IN_SUBDOMAIN", "critical", `Tên miền chứa dấu hiệu mạo danh ${impersonated.name}.`);
  if (typo && typo !== impersonated) add("URL_TYPOSQUAT", "critical", `Tên miền gần giống tên ${typo.name}.`);
  if (official) add("URL_OFFICIAL", "info", `Tên miền nằm trong danh mục của ${official.name}.`);
  if (hostname.split(".").some(label => label.startsWith("xn--"))) {
    add("URL_PUNYCODE", "warning", "Tên miền dùng ký tự quốc tế có thể dễ nhầm với tên khác.");
  }
  if (shortener) add("URL_SHORTENER", "warning", "Liên kết rút gọn che địa chỉ đích.");
  if (ip) add("URL_IP_HOST", "warning", "Liên kết dùng địa chỉ IP thay cho tên miền.");
  if (riskyTld) add("URL_RISKY_TLD", "warning", "Hậu tố tên miền cần kiểm tra thêm.");
  if (url.protocol === "http:") add("URL_NO_HTTPS", "warning", "Liên kết dùng HTTP.");
  if (url.username || url.password) add("URL_USERINFO", "warning", "Liên kết có thông tin đăng nhập trước tên máy chủ.");
  if (young) add("URL_NEW_DOMAIN", impersonated || typo ? "critical" : "warning", "Tên miền được đăng ký dưới 30 ngày.");
  if (ageDays === null && !ip) add("URL_AGE_UNKNOWN", "info", "Chưa xác minh được tuổi tên miền.");
  return { url: url.href, domain: domain ?? hostname, ageDays, reasons };
}
