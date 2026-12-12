import { addAbortListener } from "node:events";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function ascii(value) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^ -~]/g, " ")
    .trim();
}

function buildMessage(input, env) {
  const app = ascii(env.APP_NAME ?? "") || "La chan chong lua dao";
  const user = ascii(env.USER_NAME ?? "") || "Nguoi than";
  const scenario = ascii(input.scenarioName ?? "") || "noi dung dang ngo";

  if (input.level.toUpperCase() === "RED") {
    const suffix = ". Hay goi lai ngay. Khong chuyen tien.";
    const prefix = `[${app.slice(0, 24)}] CANH BAO: ${user.slice(0, 24)} vua gap noi dung LUA DAO (`;
    const maxScenarioLength = 159 - prefix.length - suffix.length;
    return `${prefix}${scenario.slice(0, maxScenarioLength)})${suffix}`;
  }

  return `[${app.slice(0, 24)}] ${user.slice(0, 24)} nho ban kiem tra giup mot noi dung dang ngo. Hay goi lai som.`;
}

export function createSmsService({ env = process.env, fetcher = fetch, now = Date.now } = {}) {
  let attempts = [];

  async function requestTextBee(path, apiKey, body) {
    const baseUrl = (env.TEXTBEE_BASE_URL?.trim() || "https://api.textbee.dev/api/v1").replace(/\/+$/, "");
    const signal = AbortSignal.timeout(10_000);

    const send = async () => {
      const response = await fetcher(`${baseUrl}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          "x-api-key": apiKey,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal,
      });

      const result = response.ok ? await response.json() : undefined;
      return { status: response.status, result };
    };

    let listener;
    const timeout = new Promise((_, reject) => {
      listener = addAbortListener(signal, () => reject(signal.reason));
    });

    try {
      return await Promise.race([send(), timeout]);
    } catch {
      return {
        status: signal.aborted ? "timeout" : "failed",
        result: undefined,
      };
    } finally {
      listener?.[Symbol.dispose]();
    }
  }

  async function sendAlertSms(input) {
    if (!input.manual && input.level.toUpperCase() !== "RED") {
      return { triggered: false, status: "not_needed", recipients: 0 };
    }

    const apiKey = env.TEXTBEE_API_KEY?.trim();
    const deviceId = env.TEXTBEE_DEVICE_ID?.trim();
    if (!apiKey || !deviceId) {
      return { triggered: false, status: "no_device", recipients: 0 };
    }

    const rawList = Array.isArray(input.recipientsOverride)
      ? input.recipientsOverride
      : (env.ALERT_RECIPIENTS ?? "").split(",");
    const recipients = [
      ...new Set(
        rawList
          .map(number => String(number).trim())
          .filter(Boolean),
      ),
    ];

    const validRecipients =
      recipients.length >= 1 &&
      recipients.length <= 3 &&
      recipients.every(number => /^\+[1-9]\d{1,14}$/.test(number));

    if (!validRecipients) {
      return { triggered: false, status: "failed", recipients: 0 };
    }

    const at = now();
    attempts = attempts.filter(attempt => at - attempt.at < DAY);

    const duplicate = attempts.some(
      attempt => attempt.contentHash === input.contentHash && at - attempt.at < 5 * MINUTE,
    );
    if (duplicate) {
      return { triggered: false, status: "duplicate", recipients: 0 };
    }

    const recent = attempts.filter(attempt => at - attempt.at < HOUR);
    const hourlyCount = recent.reduce((total, attempt) => total + attempt.recipients.length, 0);
    const dailyCount = attempts.reduce((total, attempt) => total + attempt.recipients.length, 0);
    const onCooldown = recent.some(
      attempt => at - attempt.at < MINUTE && attempt.recipients.some(number => recipients.includes(number)),
    );

    if (onCooldown || hourlyCount + recipients.length > 10 || dailyCount + recipients.length > 30) {
      return { triggered: false, status: "rate_limited", recipients: 0 };
    }

    const attempt = {
      requestId: input.requestId,
      contentHash: input.contentHash,
      recipients,
      at,
      deviceId,
    };
    attempts.push(attempt);

    const { status, result } = await requestTextBee("/gateway/send-sms", apiKey, {
      deviceId,
      recipients,
      message: buildMessage(input, env),
    });

    // Keep the reservation when TextBee may have accepted a request with no usable response.
    if (typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 409) {
      attempts = attempts.filter(entry => entry !== attempt);
    }

    if (status === "timeout") {
      return { triggered: true, status: "timeout", recipients: recipients.length };
    }

    const smsBatchId = result?.data?.smsBatchId;
    if (status !== 200 || result?.data?.success === false || typeof smsBatchId !== "string" || !smsBatchId) {
      return { triggered: true, status: "failed", recipients: recipients.length };
    }

    attempt.smsBatchId = smsBatchId;
    return {
      triggered: true,
      status: "pending",
      recipients: recipients.length,
      smsBatchId,
    };
  }

  async function getAlertSmsStatus(requestId) {
    const attempt = attempts.findLast(
      entry => entry.requestId === requestId && now() - entry.at < DAY,
    );
    if (!attempt?.smsBatchId) {
      return { status: "unknown" };
    }

    const apiKey = env.TEXTBEE_API_KEY?.trim();
    if (!apiKey) {
      return { status: "unknown" };
    }

    const smsBatchId = attempt.smsBatchId;
    const path = `/gateway/devices/${encodeURIComponent(attempt.deviceId)}/sms-batch/${encodeURIComponent(smsBatchId)}`;
    const { result } = await requestTextBee(path, apiKey);
    const batch = result?.data?.batch;

    switch (batch?.status) {
      case "completed":
        return {
          status: batch.deliveredCount === attempt.recipients.length ? "delivered" : "sent",
          smsBatchId,
        };
      case "processing":
      case "pending":
        return { status: "pending", smsBatchId };
      case "partial_success":
      case "failed":
        return { status: batch.status, smsBatchId };
      default:
        return { status: "unknown", smsBatchId };
    }
  }

  return { sendAlertSms, getAlertSmsStatus };
}

export const { sendAlertSms, getAlertSmsStatus } = createSmsService();
