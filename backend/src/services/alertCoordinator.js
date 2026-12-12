// @ts-check
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const DEFAULT_ACK_TIMEOUT_MS = 30_000;

/**
 * @typedef {object} AlertTriggerInput
 * @property {string} requestId
 * @property {string} level
 * @property {string} [headline]
 * @property {string | null} scenarioName
 * @property {string} contentHash
 * @property {string[]} [recipientsOverride]
 * @property {string} [familyCode]
 * @property {Promise<boolean>} [checkLogged]
 */

/**
 * @param {{
 *   sendPush: (input: { tokens: string[], requestId: string, level: string, headline?: string, scenarioName?: string | null, requiresAck?: boolean }) => Promise<{ ok: boolean, sent: number, invalidTokens?: string[] }>,
 *   sendSms: (input: any) => Promise<{ triggered: boolean, status: string, recipients: number }>,
 *   getSmsStatus: (requestId: string) => Promise<{ status: string }>,
 *   logSms?: (input: { requestId: string, maskedPhone: string, status: string }) => Promise<unknown>,
 *   ackTimeoutMs?: number,
 *   tokenStorePath?: string,
 * }} deps
 */
export function createAlertCoordinator(deps) {
  const ackTimeoutMs = deps.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;

  /** @type {Map<string, { token: string, familyCode: string, label: string, updatedAt: number }>} */
  const guardianTokens = new Map();

  if (deps.tokenStorePath && existsSync(deps.tokenStorePath)) {
    try {
      const saved = JSON.parse(readFileSync(deps.tokenStorePath, "utf8"));
      if (Array.isArray(saved)) {
        for (const entry of saved) {
          if (entry && typeof entry.token === "string" && entry.token.trim()) {
            guardianTokens.set(entry.token.trim(), {
              token: entry.token.trim(),
              familyCode: typeof entry.familyCode === "string" ? entry.familyCode.trim() : "",
              label: typeof entry.label === "string" ? entry.label.trim() : "Người thân",
              updatedAt: Number(entry.updatedAt) || Date.now(),
            });
          }
        }
      }
    } catch {
      // Bỏ qua file cache hỏng và dùng danh sách trống.
    }
  }

  function persistTokens() {
    if (!deps.tokenStorePath) return;
    try {
      writeFileSync(deps.tokenStorePath, JSON.stringify([...guardianTokens.values()], null, 2), "utf8");
    } catch {
      // Không chặn luồng chính nếu không ghi được cache tạm.
    }
  }

  /**
   * @type {Map<string, {
   *   status: string,
   *   timer: ReturnType<typeof setTimeout> | null,
   *   smsFallbackTriggered: boolean,
   *   recipients: number,
   *   smsInput: any,
   *   checkLogged?: Promise<boolean>,
   * }>}
   */
  const alertStates = new Map();

  /** @param {{ token: string, role?: string, familyCode?: string, label?: string }} input */
  function registerDeviceToken(input) {
    const token = input.token.trim();
    const role = input.role?.trim().toLowerCase() || "guardian";
    const familyCode = input.familyCode?.trim() || "";
    const label = input.label?.trim() || "Người thân";

    if (role !== "guardian") {
      guardianTokens.delete(token);
      persistTokens();
      return { registered: false, activeTokens: guardianTokens.size };
    }

    if (guardianTokens.has(token)) guardianTokens.delete(token);
    if (guardianTokens.size >= 20) {
      const oldest = guardianTokens.keys().next().value;
      if (oldest !== undefined) guardianTokens.delete(oldest);
    }
    guardianTokens.set(token, { token, familyCode, label, updatedAt: Date.now() });
    persistTokens();
    return { registered: true, activeTokens: guardianTokens.size };
  }

  /** @param {string} [familyCode] */
  function listTokensForFamily(familyCode) {
    const cleanCode = familyCode?.trim() || "";
    if (cleanCode) {
      const matched = [...guardianTokens.values()]
        .filter(entry => entry.familyCode === cleanCode)
        .map(entry => entry.token);
      if (matched.length > 0) return matched;
    }
    return [...guardianTokens.values()].map(entry => entry.token);
  }

  /** @param {string} requestId */
  async function runSmsFallback(requestId) {
    const state = alertStates.get(requestId);
    if (!state || state.smsFallbackTriggered || state.status === "push_delivered") return null;

    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.smsFallbackTriggered = true;

    const smsResult = await Promise.resolve()
      .then(() => deps.sendSms(state.smsInput))
      .catch(() => ({ triggered: false, status: "failed", recipients: 0 }));

    state.status = smsResult.status;
    state.recipients = smsResult.recipients;

    void state.checkLogged
      ?.then(async ok => {
        if (ok && deps.logSms) {
          await deps.logSms({ requestId, maskedPhone: "****", status: smsResult.status });
        }
      })
      .catch(() => {});

    return smsResult;
  }

  /** @param {{ requestId: string, level: string, headline?: string, scenarioName: string | null, familyCode?: string }} input */
  async function triggerPushOnly(input) {
    const tokens = listTokensForFamily(input.familyCode);
    if (!tokens.length) {
      return { triggered: false, status: "no_tokens", recipients: 0 };
    }
    const pushResult = await Promise.resolve()
      .then(() => deps.sendPush({
        tokens,
        requestId: input.requestId,
        level: input.level,
        headline: input.headline,
        scenarioName: input.scenarioName,
        requiresAck: false,
      }))
      .catch(() => ({ ok: false, sent: 0, invalidTokens: /** @type {string[]} */ ([]) }));

    for (const badToken of pushResult.invalidTokens ?? []) {
      guardianTokens.delete(badToken);
    }
    if ((pushResult.invalidTokens ?? []).length > 0) persistTokens();

    return {
      triggered: Boolean(pushResult.ok && pushResult.sent > 0),
      status: pushResult.ok && pushResult.sent > 0 ? "push_sent" : "fcm_failed",
      recipients: Number(pushResult.sent ?? 0),
    };
  }

  /** @param {AlertTriggerInput} input */
  async function triggerAlert(input) {
    const existing = alertStates.get(input.requestId);
    if (existing && (existing.status === "waiting_ack" || existing.status === "push_delivered")) {
      return {
        triggered: false,
        status: existing.status,
        recipients: existing.recipients,
      };
    }

    const smsInput = {
      requestId: input.requestId,
      level: input.level,
      scenarioName: input.scenarioName,
      contentHash: input.contentHash,
      manual: true,
      ...(input.recipientsOverride ? { recipientsOverride: input.recipientsOverride } : {}),
    };

    const tokens = listTokensForFamily(input.familyCode);
    if (tokens.length > 0) {
      const pushResult = await Promise.resolve()
        .then(() => deps.sendPush({
          tokens,
          requestId: input.requestId,
          level: input.level,
          headline: input.headline,
          scenarioName: input.scenarioName,
          requiresAck: true,
        }))
        .catch(() => ({ ok: false, sent: 0, invalidTokens: /** @type {string[]} */ ([]) }));

      for (const badToken of pushResult.invalidTokens ?? []) {
        guardianTokens.delete(badToken);
      }
      if ((pushResult.invalidTokens ?? []).length > 0) persistTokens();

      if (pushResult.ok && pushResult.sent > 0) {
        const timer = setTimeout(() => {
          void runSmsFallback(input.requestId);
        }, ackTimeoutMs);
        timer.unref?.();

        alertStates.set(input.requestId, {
          status: "waiting_ack",
          timer,
          smsFallbackTriggered: false,
          recipients: pushResult.sent,
          smsInput,
          checkLogged: input.checkLogged,
        });

        return {
          triggered: true,
          status: "waiting_ack",
          recipients: pushResult.sent,
          channel: "fcm",
        };
      }
    }

    // Không có thiết bị nhận FCM hoặc gửi FCM thất bại -> gửi SMS trực tiếp.
    alertStates.set(input.requestId, {
      status: "pending",
      timer: null,
      smsFallbackTriggered: false,
      recipients: 0,
      smsInput,
      checkLogged: input.checkLogged,
    });
    const smsResult = await runSmsFallback(input.requestId);
    return smsResult ?? { triggered: false, status: "failed", recipients: 0 };
  }

  /** @param {string} requestId */
  function acknowledgeAlert(requestId) {
    const state = alertStates.get(requestId);
    if (!state) return { ok: false, status: "unknown" };
    if (state.smsFallbackTriggered) {
      return { ok: true, status: state.status, fallbackAlreadySent: true };
    }
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.status = "push_delivered";
    return { ok: true, status: "push_delivered", fallbackAlreadySent: false };
  }

  /** @param {string} requestId */
  async function getAlertStatus(requestId) {
    const state = alertStates.get(requestId);
    if (!state) {
      return deps.getSmsStatus(requestId);
    }
    if (!state.smsFallbackTriggered) {
      return { status: state.status };
    }
    return deps.getSmsStatus(requestId);
  }

  function dispose() {
    for (const state of alertStates.values()) {
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
      }
    }
    alertStates.clear();
  }

  return {
    registerDeviceToken,
    listTokensForFamily,
    getTokenCount: () => guardianTokens.size,
    triggerPushOnly,
    triggerAlert,
    acknowledgeAlert,
    getAlertStatus,
    dispose,
  };
}
