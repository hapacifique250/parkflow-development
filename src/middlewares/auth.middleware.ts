import { type Request, type Response, type NextFunction } from "express";

import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { asyncHandler } from "@/utils/async-handler.js";
import { verifyAccessToken } from "@/shared/services/token.service.js";
import { findUserWithOrgById } from "@/modules/auth/auth.repo.js";
import { assertAccountUsable } from "@/modules/auth/auth.utils.js";
import type { UserRole } from "@/db/schemas/user.schema.js";

/**
 * Requires `Authorization: Bearer <access token>`.
 *
 * Besides verifying the JWT it re-reads the user, so that:
 *  - deactivated users / suspended organizations are blocked immediately,
 *  - role changes apply immediately (the DB is the source of truth),
 *  - tokens issued before a password change are rejected.
 */
export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const [scheme, token] = header?.split(" ") ?? [];
    if (!token || scheme?.toLowerCase() !== "bearer") {
      throw new AppError(ERROR_CODES.UNAUTHORIZED);
    }

    const claims = verifyAccessToken(token);

    const row = await findUserWithOrgById(claims.sub);
    if (!row) throw new AppError(ERROR_CODES.UNAUTHORIZED);

    const { user, organization } = row;
    assertAccountUsable(user, organization);

    if (user.passwordChangedAt && Math.floor(user.passwordChangedAt.getTime() / 1000) > claims.iat) {
      throw new AppError(ERROR_CODES.INVALID_TOKEN, "Session is no longer valid. Please sign in again.");
    }

    req.user = {
      id: user.id,
      organizationId: user.organizationId,
      role: user.role,
      name: user.name,
      email: user.email,
      phone: user.phone,
    };
    next();
  }
);

/**
 * Deny-by-default role guard. Use after `authenticate`:
 *   router.post("/pricing-rules", authenticate, authorize("PARKING_OWNER"), ...)
 * SUPER_ADMIN gets no implicit access; list it explicitly where it belongs.
 */
export const authorize =
  (...allowed: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(ERROR_CODES.UNAUTHORIZED));
    if (!allowed.includes(req.user.role)) return next(new AppError(ERROR_CODES.FORBIDDEN));
    next();
  };
