// @ts-check
import { apiKey, extensionOrigin } from "../config.js";

/** @param {{apiKey?: string, extensionOrigin?: string}} config */
export function createExtensionAuth(config = {}) {
  const key = config.apiKey ?? apiKey;
  const allowedOrigin = config.extensionOrigin ?? extensionOrigin;

  /** @type {import("express").RequestHandler} */
  const allowExtension = (request, response, next) => {
    const origin = request.get("Origin");
    response.vary("Origin");
    if (origin) {
      const permitted = allowedOrigin
        ? origin === allowedOrigin
        : origin.startsWith("chrome-extension://");
      if (!permitted) {
        return response.status(403).json({ detail: "Origin không được phép." });
      }
      response.set("Access-Control-Allow-Origin", origin);
      response.set("Access-Control-Allow-Headers", "Content-Type, X-Api-Key");
      response.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (request.method === "OPTIONS") return response.sendStatus(204);
    return next();
  };

  /** @type {import("express").RequestHandler} */
  const requireApiKey = (request, response, next) => {
    if (!key || request.get("X-Api-Key") !== key) {
      return response.status(401).json({ detail: "Khóa API không hợp lệ." });
    }
    return next();
  };
  return { allowExtension, requireApiKey };
}
