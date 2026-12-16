import { type Request, type Response, type NextFunction } from "express";

const REQUEST_TIMEOUT_MS = 30_000;

export const requestTimeout = (_req: Request, res: Response, next: NextFunction): void => {
  const timer = setTimeout(() => {
    if (res.headersSent) {
      res.destroy();
      return;
    }

    res.status(503).json({
      success: false,
      error: {
        code: "REQUEST_TIMEOUT",
        message: "The request timed out.",
        timestamp: new Date().toISOString(),
      },
    });
  }, REQUEST_TIMEOUT_MS);

  timer.unref();
  res.once("finish", () => clearTimeout(timer));
  res.once("close", () => clearTimeout(timer));
  next();
};

const supportedContentTypes = ["application/json", "multipart/form-data"];
const bodyMethods = new Set(["POST", "PUT", "PATCH"]);

export const requireSupportedContentType = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const hasBody = Boolean(req.headers["transfer-encoding"]) ||
    (Number(req.headers["content-length"]) > 0);

  if (!bodyMethods.has(req.method) || !hasBody) {
    next();
    return;
  }

  const contentType = req.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType && supportedContentTypes.includes(contentType)) {
    next();
    return;
  }

  res.status(415).json({
    success: false,
    error: {
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Content-Type must be application/json or multipart/form-data.",
      timestamp: new Date().toISOString(),
    },
  });
};
