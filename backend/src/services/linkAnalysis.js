import { activeClauses } from "./scorer.js";
import { decideLink } from "./linkRisk.js";

export function validLinkInput(input) {
  const text = value => typeof value === "string" && value.length <= 2000;
  const list = items => Array.isArray(items) && items.length <= 5 && items.every(text);
  const urls = input?.urls;
  return Array.isArray(urls) && urls.length > 0 && urls.length <= 6 &&
    new Set(urls).size === urls.length && urls.every(u => typeof u === "string" && u.length <= 8192 &&
      URL.canParse(u) && /^https?:\/\//i.test(u)) && text(input.text) &&
    typeof input.senderKnown === "boolean" && list(input.before) && list(input.after) &&
    (input.senderKnown || !(input.before.length || input.after.length));
}

function mask(text, urls) {
  return text.replace(/(?:https?:\/\/|www\.)[^\s<>]+/gi, value => {
    const clean = value.replace(/[),.!?;]+$/,"");
    const index = urls.indexOf(URL.parse(clean)?.href);
    return (index < 0 ? "[URL khác]" : "[URL:" + index + "]") + value.slice(clean.length);
  }).replace(/(?:\d[ .-]?){4,}/g, "[số]")
    .replace(/((?:mật khẩu|mat khau|password|otp)(?:\s*(?:là|[:=])\s*|\s+))(?!\[URL)[^\s,;]+/giu, "$1[ẩn]");
}

function requestSignal(clause) {
  if (/(?:đừng|không|chớ)\s+(?:bao giờ\s+)?(?:nhập|gửi|đưa|đọc|chia sẻ)/u.test(clause)) return;
  if (/(?:nhập|nhap|cung cấp|gửi|gui|đọc|chia sẻ|điền|đưa).{0,45}\botp\b/u.test(clause)) return "OTP_REQUEST";
  if (/(?:nhập|nhap|cung cấp|gửi|gui|đọc|chia sẻ|điền|đưa).{0,45}(?:mật khẩu|mat khau|password)/u.test(clause)) return "PASSWORD_REQUEST";
  if (/đăng nhập|dang nhap/u.test(clause)) return "LOGIN_REQUEST";
}

/** @returns {Promise<import("../types/analysis.js").LinkDecision[]>} */
export async function analyzeLinks(input, signal, deps) {
  const {urls} = input;
  const messages = [...input.before,input.text,...input.after].map(t => mask(t, urls));
  const hosts = urls.map(u => new URL(u).hostname);
  const results = urls.map(url => ({url, signals:[], quotes:[], missing: input.senderKnown ? [] : ["context"]}));
  let findings, brands;
  async function collect(work) {
    try { await work(); } catch { /* unset results count as unavailable below */ }
  }
  const local = [], google = [];
  const jobs = [
    collect(async () => { findings = await deps.analyzeLinkContext({urls:hosts,messages},signal); }),
    collect(async () => { brands = await deps.listBrands(); }),
    ...urls.flatMap((url,i) => [
      collect(async () => { local[i] = await deps.analyzeUrl(url); }),
      collect(async () => { google[i] = await deps.checkGoogle(url,signal); }),
    ])
  ];
  await Promise.race([Promise.all(jobs), new Promise(resolve => signal.addEventListener("abort",resolve,{once:true}))]);
  return results.map((row,i) => {
    const {signals,quotes,missing} = row;
    if (!local[i] || !brands?.length) missing.push("local");
    for (const {code} of local[i]?.reasons ?? []) {
      if (code.endsWith("_UNAVAILABLE")) missing.push("local");
      else signals.push(code);
    }
    if (google[i] === "hit") signals.push("GOOGLE_HIT");
    else if (google[i] !== "clear") missing.push("google");
    if (!findings) missing.push("ai");
    const marker = "[URL:" + i + "]";
    for (const message of messages) {
      const scoped = message.includes("[URL") ? message.includes(marker) : urls.length === 1 && !input.multiple;
      if (!scoped) continue;
      const flags = (findings ?? []).filter(f => f.index === i && f.quote?.trim() && message.includes(f.quote));
      for (const sentence of message.split(/[.!?;\n]+/)) {
        const demand = activeClauses(sentence).map(requestSignal).find(Boolean);
        if (!demand) continue;
        const markers = sentence.match(/\[URL[^\]]*\]/g) ?? [];
        if (markers.length && !markers.includes(marker)) continue;
        if (markers.length > 1 || (!markers.length && (input.multiple || urls.length>1))) {
          signals.push("AMBIGUOUS_REQUEST");
          continue;
        }
        signals.push(demand);
        quotes.push(message.slice(0,240));
      }
      for (const flag of flags) {
        signals.push("AI_SUSPICION");
        quotes.push(flag.quote.slice(0,240));
      }
    }
    const context = messages.join(" ").toLowerCase();
    if (signals.includes("LOGIN_REQUEST") && brands?.some(b =>
      b.keywords.some(k => k.length >= 4 && context.includes(k.toLowerCase())) &&
      !b.officialDomains.some(d => hosts[i] === d || hosts[i].endsWith("."+d)))) {
      signals.push("BRAND_MISMATCH");
    }
    return decideLink({...row,quotes:[...new Set(quotes)]});
  });
}
