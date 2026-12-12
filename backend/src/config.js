// @ts-check
export const LOCAL_HOST = process.env.HOST?.trim() || "127.0.0.1";
export const PORT = Number(process.env.PORT ?? 8000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT phải là số nguyên từ 1 đến 65535.");
}
export const apiKey = process.env.API_KEY?.trim();
export const extensionOrigin = process.env.EXTENSION_ID?.trim()
  ? `chrome-extension://${process.env.EXTENSION_ID.trim()}`
  : undefined;
export const MAX_SCAN_LENGTH = 3000;
