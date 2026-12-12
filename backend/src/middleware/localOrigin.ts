import type { NextFunction, Request, Response } from "express";

export function allowLocalScan(request: Request, response: Response, next: NextFunction) {
  // Origin filtering for the local demo; public deployments need authentication.
  const origin = request.get("origin");
  const localOrigin = `${request.protocol}://${request.get("host")}`;
  if (origin && origin !== localOrigin && !origin.startsWith("chrome-extension://")) {
    return response.status(403).json({ detail: "Origin không được phép." });
  }
  return next();
}
