import { createHash, randomBytes } from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";

import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { USER_ROLES, type UserRole } from "@/db/schemas/user.schema.js";

const ISSUER = "parkflow-api";
const AUDIENCE = "parkflow-clients";

export interface AccessTokenClaims {
  /** user id */
  sub: string;
  /** organization id (null for SUPER_ADMIN) */
  org: string | null;
  role: UserRole;
  /** issued-at / expiry, seconds since epoch */
  iat: number;
  exp: number;
}

export const signAccessToken = (user: {
  id: string;
  organizationId: string | null;
  role: UserRole;
}): string =>
  jwt.sign({ org: user.organizationId, role: user.role }, config.auth.accessSecret, {
    algorithm: "HS256",
    subject: user.id,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: config.auth.accessTtlSeconds,
  });

export const verifyAccessToken = (token: string): AccessTokenClaims => {
  let decoded: JwtPayload;
  try {
    const result = jwt.verify(token, config.auth.accessSecret, {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof result === "string") throw new Error("Unexpected token payload");
    decoded = result;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(ERROR_CODES.TOKEN_EXPIRED);
    }
    throw new AppError(ERROR_CODES.INVALID_TOKEN);
  }

  const { sub, org, role, iat, exp } = decoded as JwtPayload & {
    org?: string | null;
    role?: string;
  };

  if (
    typeof sub !== "string" ||
    typeof iat !== "number" ||
    typeof exp !== "number" ||
    !USER_ROLES.includes(role as UserRole)
  ) {
    throw new AppError(ERROR_CODES.INVALID_TOKEN);
  }

  return { sub, org: org ?? null, role: role as UserRole, iat, exp };
};

/** SHA-256 hex digest. Tokens are high-entropy, so a fast hash is appropriate. */
export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

/** Creates a random opaque token (refresh / password reset) plus its hash. */
export const generateOpaqueToken = (): { token: string; hash: string } => {
  const token = randomBytes(48).toString("base64url");
  return { token, hash: hashToken(token) };
};
