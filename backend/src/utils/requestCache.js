// @ts-check
const ttlMs = 30 * 60 * 1000;

/** @typedef {{ level: string, headline?: string, scenarioName: string | null, hash: string, checkLogged?: Promise<boolean>, automaticSms?: Promise<{triggered: boolean, status: string, recipients: number}> }} RequestMeta */
/** @type {Map<string, { meta: RequestMeta, expiresAt: number }>} */
const entries = new Map();

/** @param {string} requestId @param {RequestMeta} meta */
export function saveRequestMeta(requestId, meta) {
  entries.set(requestId, { meta, expiresAt: Date.now() + ttlMs });
}

/** @param {string} requestId */
export function getRequestMeta(requestId) {
  const entry = entries.get(requestId);
  if (entry && entry.expiresAt > Date.now()) return entry.meta;
  entries.delete(requestId);
  return undefined;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(id);
  }
}, 60000).unref();
