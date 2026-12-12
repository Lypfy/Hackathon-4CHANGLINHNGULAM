// @ts-check
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultServiceAccountPath = resolve(
  fileURLToPath(new URL("../../firebase-service-account.json", import.meta.url)),
);

const invalidTokenCodes = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/**
 * @typedef {object} SendPushInput
 * @property {string[]} tokens
 * @property {string} requestId
 * @property {string} level
 * @property {string} [headline]
 * @property {string | null} [scenarioName]
 * @property {boolean} [requiresAck]
 */

/**
 * @param {{ env?: Record<string, string | undefined>, readText?: (p: string) => string, exists?: (p: string) => boolean, loadAdmin?: () => Promise<any> }} [options]
 */
export function createFcmService(options = {}) {
  const env = options.env ?? process.env;
  const readText = options.readText ?? (p => readFileSync(p, "utf8"));
  const exists = options.exists ?? existsSync;
  const loadAdmin = options.loadAdmin ?? (() => import("firebase-admin"));

  /** @type {any} */
  let cachedMessaging = null;

  function resolveServiceAccount() {
    const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawJson) {
      try {
        return JSON.parse(rawJson);
      } catch {
        return null;
      }
    }
    const configuredPath = env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
    const targetPath = configuredPath ? resolve(configuredPath) : defaultServiceAccountPath;
    if (!exists(targetPath)) return null;
    try {
      return JSON.parse(readText(targetPath));
    } catch {
      return null;
    }
  }

  function isConfigured() {
    return resolveServiceAccount() !== null;
  }

  async function getMessaging() {
    if (cachedMessaging) return cachedMessaging;
    const serviceAccount = resolveServiceAccount();
    if (!serviceAccount) return null;

    const adminMod = await loadAdmin();
    const appMod = await import("firebase-admin/app");
    const msgMod = await import("firebase-admin/messaging");

    const appName = "antiscam-fcm";
    const existing = appMod.getApps().find(app => app.name === appName);
    const app = existing ?? appMod.initializeApp(
      { credential: appMod.cert(serviceAccount) },
      appName,
    );
    cachedMessaging = msgMod.getMessaging(app ?? adminMod.app?.(appName));
    return cachedMessaging;
  }

  /** @param {SendPushInput} input */
  async function sendAlertPush(input) {
    const cleanTokens = [...new Set(input.tokens.map(t => t.trim()).filter(Boolean))].slice(0, 10);
    if (!cleanTokens.length) {
      return { ok: false, reason: "no_tokens", sent: 0, invalidTokens: /** @type {string[]} */ ([]) };
    }

    const messaging = await getMessaging();
    if (!messaging) {
      return { ok: false, reason: "not_configured", sent: 0, invalidTokens: /** @type {string[]} */ ([]) };
    }

    const response = await messaging.sendEachForMulticast({
      tokens: cleanTokens,
      android: {
        priority: "high",
      },
      data: {
        type: input.requiresAck === false ? "ANTISCAM_RED_AUTO" : "ANTISCAM_ALERT",
        requiresAck: input.requiresAck === false ? "false" : "true",
        requestId: String(input.requestId),
        level: String(input.level),
        headline: String(input.headline ?? ""),
        scenarioName: String(input.scenarioName ?? ""),
      },
    });

    /** @type {string[]} */
    const invalidTokens = [];
    response.responses.forEach((/** @type {any} */ item, /** @type {number} */ index) => {
      if (!item.success && invalidTokenCodes.has(item.error?.code)) {
        invalidTokens.push(cleanTokens[index]);
      }
    });

    return {
      ok: response.successCount > 0,
      reason: response.successCount > 0 ? "ok" : "fcm_failed",
      sent: Number(response.successCount ?? 0),
      invalidTokens,
    };
  }

  return { isConfigured, sendAlertPush };
}

const defaultFcm = createFcmService();
export const isFcmConfigured = () => defaultFcm.isConfigured();
export const sendAlertPush = (/** @type {SendPushInput} */ input) => defaultFcm.sendAlertPush(input);
