// @ts-check
/** @type {import("express").RequestHandler} */
export const allowLocalScan = (request, response, next) => {
  const origin = request.get("origin");
  const localOrigin = `${request.protocol}://${request.get("host")}`;
  if (origin && origin !== localOrigin && !origin.startsWith("chrome-extension://")) {
    return response.status(403).json({ detail: "Origin không được phép." });
  }
  return next();
};
