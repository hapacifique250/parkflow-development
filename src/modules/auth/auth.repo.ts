import { and, eq, gt, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/index.js";
import type { Tx } from "@/types/db.t.js";
import {
  organizations,
  type NewOrganization,
} from "@/db/schemas/organization.schema.js";
import { users, type NewUser } from "@/db/schemas/user.schema.js";
import {
  refreshTokens,
  type NewRefreshToken,
} from "@/db/schemas/refresh-token.schema.js";
import {
  passwordResetTokens,
  type NewPasswordResetToken,
} from "@/db/schemas/password-reset-token.schema.js";

/**
 * REPO: the only place that talks to Drizzle for the auth feature.
 * Returns plain data objects; no business rules here.
 */
const conn = (tx?: Tx) => tx ?? db;

// ─── Organizations ────────────────────────────────────────────────────────────

export const createOrganization = async (data: NewOrganization, tx?: Tx) => {
  const [row] = await conn(tx).insert(organizations).values(data).returning();
  return row;
};

export const findOrganizationById = async (id: string) => {
  const [row] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
  return row ?? null;
};

// ─── Users ────────────────────────────────────────────────────────────────────

const selectUserWithOrg = () =>
  db
    .select({ user: users, organization: organizations })
    .from(users)
    .leftJoin(organizations, eq(users.organizationId, organizations.id));

export const findUserWithOrgById = async (id: string) => {
  const [row] = await selectUserWithOrg().where(eq(users.id, id)).limit(1);
  return row ?? null;
};

export const findUserWithOrgByIdentifier = async (
  identifier: { email: string } | { phone: string }
) => {
  const where = "email" in identifier
    ? eq(users.email, identifier.email)
    : eq(users.phone, identifier.phone);
  const [row] = await selectUserWithOrg().where(where).limit(1);
  return row ?? null;
};

/** Returns existing users that already use the given email and/or phone. */
export const findUsersByContact = async (email?: string, phone?: string) => {
  const conditions: SQL[] = [];
  if (email) conditions.push(eq(users.email, email));
  if (phone) conditions.push(eq(users.phone, phone));
  if (conditions.length === 0) return [];
  return db
    .select({ id: users.id, email: users.email, phone: users.phone })
    .from(users)
    .where(or(...conditions));
};

export const createUser = async (data: NewUser, tx?: Tx) => {
  const [row] = await conn(tx).insert(users).values(data).returning();
  return row;
};

/**
 * Atomically records a failed login. When the counter reaches `maxAttempts`
 * the account is locked until `lockUntil` and the counter restarts at 0.
 * Done in SQL so concurrent attempts cannot under-count.
 */
export const registerFailedLogin = async (
  userId: string,
  maxAttempts: number,
  lockUntil: Date
) => {
  await db
    .update(users)
    .set({
      failedLoginAttempts: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${maxAttempts} THEN 0 ELSE ${users.failedLoginAttempts} + 1 END`,
      lockedUntil: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${maxAttempts} THEN ${lockUntil.toISOString()}::timestamptz ELSE ${users.lockedUntil} END`,
    })
    .where(eq(users.id, userId));
};

export const registerSuccessfulLogin = async (userId: string) => {
  await db
    .update(users)
    .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
    .where(eq(users.id, userId));
};

export const updatePassword = async (userId: string, passwordHash: string, tx?: Tx) => {
  await conn(tx)
    .update(users)
    .set({
      passwordHash,
      passwordChangedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
    })
    .where(eq(users.id, userId));
};

// ─── Refresh tokens ───────────────────────────────────────────────────────────

export const insertRefreshToken = async (data: NewRefreshToken, tx?: Tx) => {
  await conn(tx).insert(refreshTokens).values(data);
};

export const findRefreshTokenByHash = async (tokenHash: string) => {
  const [row] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return row ?? null;
};

/**
 * Revokes a token only if it is still active. Returns false when another
 * request already revoked it (concurrent reuse) so callers can react.
 */
export const revokeRefreshTokenIfActive = async (
  id: string,
  replacedById: string | null,
  tx?: Tx
): Promise<boolean> => {
  const rows = await conn(tx)
    .update(refreshTokens)
    .set({ revokedAt: new Date(), replacedById })
    .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
    .returning({ id: refreshTokens.id });
  return rows.length > 0;
};

export const revokeTokenFamily = async (familyId: string, tx?: Tx) => {
  await conn(tx)
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
};

export const revokeAllTokensForUser = async (userId: string, tx?: Tx) => {
  await conn(tx)
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
};

// ─── Password reset tokens ────────────────────────────────────────────────────

export const insertPasswordResetToken = async (data: NewPasswordResetToken, tx?: Tx) => {
  await conn(tx).insert(passwordResetTokens).values(data);
};

export const findPasswordResetTokenByHash = async (tokenHash: string) => {
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);
  return row ?? null;
};

/** Marks a reset token used; false if it was already used or has expired. */
export const consumePasswordResetToken = async (id: string, tx?: Tx): Promise<boolean> => {
  const rows = await conn(tx)
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.id, id),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date())
      )
    )
    .returning({ id: passwordResetTokens.id });
  return rows.length > 0;
};

/** Burns every still-unused reset token of a user. */
export const invalidatePasswordResetTokens = async (userId: string, tx?: Tx) => {
  await conn(tx)
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
};
