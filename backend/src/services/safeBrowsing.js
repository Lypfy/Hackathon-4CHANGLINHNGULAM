import { createHash } from "node:crypto";
import { getDomain } from "tldts";

const cache = new Map();
const threats = new Set(["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"]);

// https://developers.google.com/safe-browsing/reference/URLs.and.Hashing
export function urlHashes(raw) {
  const url = new URL(raw);
  const host = url.hostname.replace(/^\.+|\.+$/g, "").replace(/\.{2,}/g, ".");
  const hosts = new Set([host]);
  const domain = getDomain(host, {allowPrivateDomains:true});
  if (domain) {
    const labels = host.split(".");
    for (let n = domain.split(".").length; n < labels.length && hosts.size < 5; n++) {
      hosts.add(labels.slice(-n).join("."));
    }
  }
  let path = url.pathname + url.search;
  while (/%[a-f\d]{2}/i.test(path)) {
    path = path.replace(/%([a-f\d]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex,16)));
  }
  path = path.replace(/[\x00-\x20\x7f-\xff#%]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2,"0"));
  const [base, ...query] = path.split("?");
  const clean = new URL("https://example.org" + base.replace(/\/+/g, "/")).pathname;
  const paths = new Set([clean]);
  if (query.length) paths.add(clean + "?" + query.join("?"));
  for (const {index} of [...clean.matchAll(/\//g)].slice(0,4)) paths.add(clean.slice(0,index+1));
  return [...hosts].flatMap(h => [...paths].map(p => createHash("sha256").update(h+p).digest()));
}

export async function checkGoogle(url, signal) {
  const key = process.env.SAFE_BROWSING_API_KEY?.trim();
  if (!key) return "error";
  try {
    const hashes = urlHashes(url);
    const prefix = hash => hash.subarray(0,4).toString("base64");
    const now = Date.now();
    for (const [id, item] of cache) if (item.until <= now) cache.delete(id);
    const ids = [...new Set(hashes.map(prefix))];
    const missing = ids.filter(id => !cache.has(id));
    if (missing.length) {
      const request = new URL("https://safebrowsing.googleapis.com/v5/hashes:search");
      for (const id of missing) request.searchParams.append("hashPrefixes",id);
      const response = await fetch(request,{headers:{"X-Goog-Api-Key":key}, signal, redirect:"error"});
      if (!response.ok) return "error";
      const {fullHashes = [], cacheDuration} = await response.json();
      if (!/^\d+(\.\d+)?s$/.test(cacheDuration) || !Array.isArray(fullHashes)) return "error";
      const until = Date.now() + parseFloat(cacheDuration)*1000;
      const hits = new Set();
      for (const {fullHash,fullHashDetails} of fullHashes) {
        if (typeof fullHash !== "string" || Buffer.from(fullHash,"base64").length !== 32 ||
            !Array.isArray(fullHashDetails) || !fullHashDetails.length ||
            fullHashDetails.some(d => typeof d?.threatType !== "string" ||
              (d.attributes !== undefined && !Array.isArray(d.attributes)))) return "error";
        if (fullHashDetails.some(d => threats.has(d.threatType) && !d.attributes?.length)) hits.add(fullHash);
      }
      for (const id of missing) cache.set(id,{until,hits});
    }
    return hashes.some(hash => cache.get(prefix(hash))?.hits.has(hash.toString("base64"))) ? "hit" : "clear";
  } catch {
    return "error";
  }
}
