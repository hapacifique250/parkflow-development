import { randomUUID } from "node:crypto";

import { db } from "@/db/index.js";
import { config } from "@/config/env.js";
import type { Tx } from "@/types/db.t.js";
import type { AuthUser } from "@/types/auth.t.js";
import type { User } from "@/db/schemas/user.schema.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { hashPassword, verifyDummyPassword, verifyPassword } from "@/shared/services/password.service.js";
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
} from "@/shared/services/token.service.js";
import { sendMail } from "@/shared/services/mail.service.js";

import * as repo from "./auth.repo.js";
import {
  CREATABLE_ROLES,
  assertAccountUsable,
  parseIdentifier,
  toConflictError,
  toPublicUser,
} from "./auth.utils.js";
import type {
  AuthContext,
  AuthTokens,
  ChangePasswordInput,
  CreateStaffInput,
  LoginInput,
  PublicUser,
  RegisterInput,
  ResetPasswordInput,
} from "./auth.types.js";

/**
 * SERVICE: authentication business rules.
 * Sessions = short-lived JWT access token + rotating opaque refresh token.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── helpers ──────────────────────────────────────────────────────────────────

/** Creates an access token and stores a new refresh token (hashed). */
const issueTokens = async (
  user: Pick<User, "id" | "organizationId" | "role">,
  ctx: AuthContext,
  opts: { familyId?: string; refreshId?: string } = {},
  tx?: Tx
): Promise<AuthTokens> => {
  const refresh = generateOpaqueToken();

  await repo.insertRefreshToken(
    {
      id: opts.refreshId ?? randomUUID(),
      userId: user.id,
      tokenHash: refresh.hash,
      familyId: opts.familyId ?? randomUUID(),
      expiresAt: new Date(Date.now() + config.auth.refreshTtlDays * DAY_MS),
      userAgent: ctx.userAgent?.slice(0, 512) ?? null,
      ipAddress: ctx.ip?.slice(0, 64) ?? null,
    },
    tx
  );

  return {
    accessToken: signAccessToken(user),
    refreshToken: refresh.token,
    tokenType: "Bearer",
    expiresIn: config.auth.accessTtlSeconds,
  };
};

const assertContactAvailable = async (email?: string, phone?: string) => {
  const existing = await repo.findUsersByContact(email, phone);
  if (email && existing.some((u) => u.email === email)) {
    throw new AppError(ERROR_CODES.EMAIL_ALREADY_EXISTS);
  }
  if (phone && existing.some((u) => u.phone === phone)) {
    throw new AppError(ERROR_CODES.PHONE_ALREADY_EXISTS);
  }
};

// ─── register (organization + owner) ──────────────────────────────────────────

export const register = async (
  input: RegisterInput,
  ctx: AuthContext
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  if (!config.auth.allowPublicRegistration) {
    throw new AppError(ERROR_CODES.REGISTRATION_DISABLED);
  }

  await assertContactAvailable(input.email, input.phone);
  const passwordHash = await hashPassword(input.password);

  try {
    return await db.transaction(async (tx) => {
      const organization = await repo.createOrganization({ name: input.organizationName }, tx);
      const user = await repo.createUser(
        {
          organizationId: organization.id,
          name: input.name,
          email: input.email,
          phone: input.phone ?? null,
          passwordHash,
          role: "PARKING_OWNER",
          lastLoginAt: new Date(),
        },
        tx
      );
      const tokens = await issueTokens(user, ctx, {}, tx);
      return { user: toPublicUser(user, organization), tokens };
    });
  } catch (err) {
    throw toConflictError(err) ?? err; // lost a race with a concurrent signup
  }
};

// ─── login ────────────────────────────────────────────────────────────────────

export const login = async (
  input: LoginInput,
  ctx: AuthContext
): Promise<{ tokens: AuthTokens }> => {
  const identifier = parseIdentifier(input.identifier);
  const row = identifier ? await repo.findUserWithOrgByIdentifier(identifier) : null;

  if (!row) {
    // Same cost and same answer as a wrong password: no account enumeration.
    await verifyDummyPassword(input.password);
    throw new AppError(ERROR_CODES.INVALID_CREDENTIALS);
  }

  const { user, organization } = row;

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const retryAfterSeconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
    throw new AppError(
      ERROR_CODES.ACCOUNT_LOCKED,
      "Too many failed attempts. Try again later.",
      { retryAfterSeconds }
    );
  }

  const passwordOk = await verifyPassword(input.password, user.passwordHash);
  if (!passwordOk) {
    await repo.registerFailedLogin(
      user.id,
      config.auth.maxFailedLogins,
      new Date(Date.now() + config.auth.lockoutMinutes * 60 * 1000)
    );
    throw new AppError(ERROR_CODES.INVALID_CREDENTIALS);
  }

  // Only after the password is proven: tell the user why they are blocked.
  assertAccountUsable(user, organization);

  await repo.registerSuccessfulLogin(user.id);
  const tokens = await issueTokens(user, ctx);

  return { tokens };
};

// ─── refresh (rotation + reuse detection) ─────────────────────────────────────

export const refresh = async (
  rawToken: string,
  ctx: AuthContext
): Promise<{ tokens: AuthTokens }> => {
  const stored = await repo.findRefreshTokenByHash(hashToken(rawToken));
  if (!stored) throw new AppError(ERROR_CODES.REFRESH_TOKEN_INVALID);

  if (stored.revokedAt) {
    // A rotated/revoked token came back: assume theft, kill the whole session.
    await repo.revokeTokenFamily(stored.familyId);
    throw new AppError(ERROR_CODES.REFRESH_TOKEN_REUSED);
  }

  if (stored.expiresAt <= new Date()) {
    throw new AppError(ERROR_CODES.REFRESH_TOKEN_INVALID, "Refresh token expired.");
  }

  const row = await repo.findUserWithOrgById(stored.userId);
  if (!row) throw new AppError(ERROR_CODES.REFRESH_TOKEN_INVALID);

  try {
    assertAccountUsable(row.user, row.organization);
  } catch (err) {
    await repo.revokeTokenFamily(stored.familyId);
    throw err;
  }

  const newId = randomUUID();
  const tokens = await db.transaction(async (tx) => {
    const claimed = await repo.revokeRefreshTokenIfActive(stored.id, newId, tx);
    if (!claimed) return null; // lost a race with another request using the same token
    return issueTokens(row.user, ctx, { familyId: stored.familyId, refreshId: newId }, tx);
  });

  if (!tokens) {
    await repo.revokeTokenFamily(stored.familyId);
    throw new AppError(ERROR_CODES.REFRESH_TOKEN_REUSED);
  }

  return { tokens };
};

// ─── logout ───────────────────────────────────────────────────────────────────

/** Ends the session the refresh token belongs to. Idempotent by design. */
export const logout = async (rawToken: string): Promise<void> => {
  const stored = await repo.findRefreshTokenByHash(hashToken(rawToken));
  if (stored) await repo.revokeTokenFamily(stored.familyId);
};

export const logoutAll = async (userId: string): Promise<void> => {
  await repo.revokeAllTokensForUser(userId);
};

// ─── me ───────────────────────────────────────────────────────────────────────

export const getProfile = async (userId: string): Promise<PublicUser> => {
  const row = await repo.findUserWithOrgById(userId);
  if (!row) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return toPublicUser(row.user, row.organization);
};

// ─── change password (authenticated) ──────────────────────────────────────────

export const changePassword = async (
  userId: string,
  input: ChangePasswordInput,
  ctx: AuthContext
): Promise<{ tokens: AuthTokens }> => {
  const row = await repo.findUserWithOrgById(userId);
  if (!row) throw new AppError(ERROR_CODES.UNAUTHORIZED);

  const currentOk = await verifyPassword(input.currentPassword, row.user.passwordHash);
  if (!currentOk) throw new AppError(ERROR_CODES.CURRENT_PASSWORD_INCORRECT);

  const newHash = await hashPassword(input.newPassword);

  const tokens = await db.transaction(async (tx) => {
    await repo.updatePassword(userId, newHash, tx);
    await repo.revokeAllTokensForUser(userId, tx); // sign out every other device
    return issueTokens(row.user, ctx, {}, tx); // keep this device signed in
  });

  return { tokens };
};

// ─── forgot / reset password ──────────────────────────────────────────────────

/**
 * Always resolves the same way whether or not the email exists.
 * The email is sent in the background so timing doesn't leak existence either.
 */
export const forgotPassword = async (email: string): Promise<void> => {
  const row = await repo.findUserWithOrgByIdentifier({ email });
  if (!row) return;

  try {
    assertAccountUsable(row.user, row.organization);
  } catch {
    return;
  }

  const { token, hash } = generateOpaqueToken();
  await db.transaction(async (tx) => {
    await repo.invalidatePasswordResetTokens(row.user.id, tx);
    await repo.insertPasswordResetToken(
      {
        userId: row.user.id,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + config.auth.resetTtlMinutes * 60 * 1000),
      },
      tx
    );
  });

  const link = `${config.auth.webAppUrl}/reset-password?token=${token}`;
  void sendMail({
    to: email,
    subject: "Reset your ParkFlow password",
    text:
      `Hello ${row.user.name},\n\n` +
      `Use the link below to choose a new password. It expires in ${config.auth.resetTtlMinutes} minutes ` +
      `and can be used once.\n\n${link}\n\n` +
      `If you didn't request this, you can ignore this email.`,
  }).catch((err) => console.error("Failed to send password reset email:", err));
};

export const resetPassword = async (input: ResetPasswordInput): Promise<void> => {
  const record = await repo.findPasswordResetTokenByHash(hashToken(input.token));
  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    throw new AppError(ERROR_CODES.RESET_TOKEN_INVALID);
  }

  const newHash = await hashPassword(input.newPassword);

  await db.transaction(async (tx) => {
    const consumed = await repo.consumePasswordResetToken(record.id, tx);
    if (!consumed) throw new AppError(ERROR_CODES.RESET_TOKEN_INVALID);

    await repo.updatePassword(record.userId, newHash, tx); // also clears any lockout
    await repo.invalidatePasswordResetTokens(record.userId, tx);
    await repo.revokeAllTokensForUser(record.userId, tx);
  });
};

// ─── staff creation (owner / manager) ─────────────────────────────────────────

export const createStaff = async (actor: AuthUser, input: CreateStaffInput): Promise<PublicUser> => {
  const allowedRoles = CREATABLE_ROLES[actor.role] ?? [];
  if (!actor.organizationId || !allowedRoles.includes(input.role)) {
    throw new AppError(ERROR_CODES.FORBIDDEN, `You are not allowed to create a ${input.role} account.`);
  }

  await assertContactAvailable(input.email, input.phone);
  const passwordHash = await hashPassword(input.password);

  try {
    const user = await repo.createUser({
      organizationId: actor.organizationId,
      name: input.name,
      email: input.email ?? null,
      phone: input.phone ?? null,
      passwordHash,
      role: input.role,
    });
    const organization = await repo.findOrganizationById(actor.organizationId);
    return toPublicUser(user, organization);
  } catch (err) {
    throw toConflictError(err) ?? err;
  }
};
