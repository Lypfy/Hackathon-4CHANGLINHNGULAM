// @ts-check

const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

/** @type {Record<string, { mimeType: string, ext: string }>} */
const MIME_MAP = {
  "audio/mp4": { mimeType: "audio/mp4", ext: "m4a" },
  "audio/m4a": { mimeType: "audio/mp4", ext: "m4a" },
  "audio/x-m4a": { mimeType: "audio/mp4", ext: "m4a" },
  "audio/aac": { mimeType: "audio/aac", ext: "aac" },
  "audio/mpeg": { mimeType: "audio/mpeg", ext: "mp3" },
  "audio/mp3": { mimeType: "audio/mpeg", ext: "mp3" },
  "audio/wav": { mimeType: "audio/wav", ext: "wav" },
  "audio/x-wav": { mimeType: "audio/wav", ext: "wav" },
  "audio/webm": { mimeType: "audio/webm", ext: "webm" },
  "audio/ogg": { mimeType: "audio/ogg", ext: "ogg" },
};

export class TranscribeError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * @param {{ audioBase64?: unknown, mimeType?: unknown, language?: unknown }} input
 * @param {{ fetchImpl?: typeof fetch, apiKey?: string, model?: string }} [options]
 * @returns {Promise<{ text: string }>}
 */
export async function transcribeAudio(input, options = {}) {
  if (typeof input?.audioBase64 !== "string" || !input.audioBase64.trim()) {
    throw new TranscribeError(400, "Thiếu dữ liệu âm thanh cần bóc tách.");
  }

  let raw = input.audioBase64.trim();
  let declaredMime = typeof input.mimeType === "string" ? input.mimeType.trim().toLowerCase() : "";
  const dataUriMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/is.exec(raw);
  if (dataUriMatch) {
    if (!declaredMime) declaredMime = dataUriMatch[1].trim().toLowerCase();
    raw = dataUriMatch[2].trim();
  }
  if (!declaredMime) declaredMime = "audio/mp4";

  const format = MIME_MAP[declaredMime];
  if (!format) {
    throw new TranscribeError(400, "Định dạng âm thanh không được hỗ trợ.");
  }

  if (
    raw.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) ||
    raw.length % 4 === 1
  ) {
    throw new TranscribeError(400, "Dữ liệu âm thanh base64 không hợp lệ hoặc quá lớn.");
  }

  const buffer = Buffer.from(raw, "base64");
  if (buffer.length < 128 || buffer.length > MAX_AUDIO_BYTES) {
    throw new TranscribeError(400, "Đoạn ghi âm quá ngắn hoặc vượt quá giới hạn 8 MB.");
  }

  const groqKey = (options.apiKey ?? process.env.GROQ_API_KEY)?.trim();
  if (!groqKey) {
    throw new TranscribeError(503, "Máy chủ chưa cấu hình GROQ_API_KEY để nhận diện giọng nói.");
  }

  const model = (options.model ?? process.env.GROQ_WHISPER_MODEL)?.trim() || "whisper-large-v3-turbo";
  const language = typeof input.language === "string" && /^[a-z]{2}$/i.test(input.language.trim())
    ? input.language.trim().toLowerCase()
    : "vi";

  const form = new FormData();
  form.append("file", new Blob([buffer], { type: format.mimeType }), `voice.${format.ext}`);
  form.append("model", model);
  form.append("language", language);
  form.append("temperature", "0");
  form.append("response_format", "json");

  const doFetch = options.fetchImpl ?? fetch;
  let res;
  try {
    res = await doFetch(GROQ_TRANSCRIBE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "timeout";
    throw new TranscribeError(502, `Không kết nối được dịch vụ nhận diện giọng nói: ${msg}`);
  }

  const rawBody = await res.text();
  if (!res.ok) {
    throw new TranscribeError(502, `Dịch vụ giọng nói trả lỗi HTTP ${res.status}.`);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new TranscribeError(502, "Phản hồi từ dịch vụ giọng nói không hợp lệ.");
  }

  const text = typeof parsed?.text === "string" ? parsed.text.trim() : "";
  return { text };
}
