// @ts-check
import { parse } from "tldts";

const linkPattern = /https?:\/\/[^\s<>"'`]+|(?<![\p{L}\p{N}@./:_-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}][\p{L}\p{N}-]*(?::\d{1,5})?(?:[/?#][^\s<>"'`]*)?/giu;
const accountPattern = /\b(?:stk|so\s+tai\s+khoan|tai\s+khoan|chuyen\s+khoan|ck|tk)\s*(?:(?:den|toi|vao|qua|la|so)\s+)*[:：#-]?\s*(\d{6,19})(?!\d)/g;
const phonePattern = /(?<![\w+])(?:\+84|0084|84|0)[ .-]?[35789](?:[ .-]?\d){8}(?!\w)/g;

/** @param {string} text */
export function removeDiacritics(text) {
  if (typeof text !== "string") return "";
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/** @param {string} text @param {number} [limit] @returns {string[]} */
export function extractUrls(text, limit = 3) {
  if (typeof text !== "string" || !text) return [];
  const urls = new Set();
  for (const [candidate] of text.matchAll(linkPattern)) {
    let link = candidate.replace(/[.,!?;:…\]}]+$/u, "");
    while (link.endsWith(")") && link.split(")").length > link.split("(").length) {
      link = link.slice(0, -1);
    }
    const explicit = /^https?:\/\//i.test(link);
    const url = URL.parse(explicit ? link : `https://${link}`);
    if (!url || (!explicit && !parse(url.hostname, { extractHostname: false }).isIcann)) continue;
    urls.add(url.href);
    if (urls.size >= limit) break;
  }
  return [...urls];
}

/** @param {string} text @returns {{ phones: string[], accounts: string[] }} */
export function extractPhonesAndAccounts(text) {
  if (typeof text !== "string" || !text) return { phones: [], accounts: [] };
  const normalized = removeDiacritics(text).toLowerCase();
  const accounts = new Set();
  const accountRanges = [];
  for (const match of normalized.matchAll(accountPattern)) {
    accounts.add(match[1]);
    accountRanges.push([match.index, match.index + match[0].length]);
  }
  const phones = new Set();
  for (const match of normalized.matchAll(phonePattern)) {
    if (accountRanges.some(([start, end]) => match.index >= start && match.index < end)) continue;
    const number = match[0].replace(/\D/g, "").replace(/^(?:0084|84)/, "0");
    phones.add(number);
  }
  return { phones: [...phones], accounts: [...accounts] };
}
