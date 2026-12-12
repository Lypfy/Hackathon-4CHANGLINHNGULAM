// @ts-check
import { apiKey, extensionOrigin } from "../config.js";

/** @type {import("express").RequestHandler} */
export const allowExtension = (request, response, next) => {
  const origin = request.get("Origin");
  response.vary("Origin");
  if (origin) {
    if (origin !== extensionOrigin) {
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
export const requireApiKey = (request, response, next) => {
  if (!apiKey || request.get("X-Api-Key") !== apiKey) {
    return response.status(401).json({ detail: "Khóa API không hợp lệ." });
  }
  return next();
};
