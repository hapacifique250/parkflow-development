import rateLimit from "express-rate-limit";
import { ipKeyGenerator } from "express-rate-limit";
import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";

const build = (windowMs: number, limit: number) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => config.environment === "test",
    handler: (_req, _res, next) => next(new AppError(ERROR_CODES.TOO_MANY_REQUESTS)),
  });

/** Credential endpoints: login, token refresh. Per client IP. */
export const credentialsRateLimiter = build(15 * 60 * 1000, 20);

/** Account-creating / email-sending endpoints: register, forgot & reset password. */
export const sensitiveActionRateLimiter = build(60 * 60 * 1000, 10);

/** Photo uploads: 60 requests per 5 minutes, keyed to the authenticated user. */
export const sessionPhotoRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.environment === "test",
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip ?? ""),
  handler: (_req, _res, next) => next(new AppError(ERROR_CODES.TOO_MANY_REQUESTS)),
});
