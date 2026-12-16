import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { Organization } from "@/db/schemas/organization.schema.js";
import type { User, UserRole } from "@/db/schemas/user.schema.js";
import type { PublicUser } from "./auth.types.js";

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

/**
 * Normalises a phone number to E.164 (+250788123456), or returns null.
 *  - "0788 123 456"     -> +250788123456 (default country code from env)
 *  - "250788123456"     -> +250788123456
 *  - "+250 788 123 456" -> +250788123456
 *  - "0044 20 7946 0958"-> +442079460958
 */
export const normalizePhone = (raw: string): string | null => {
  let v = raw.trim().replace(/[\s\-().]/g, "");
  const cc = config.auth.defaultCountryCode;

  if (v.startsWith("+")) {
    // already international
  } else if (v.startsWith("00")) {
    v = `+${v.slice(2)}`;
  } else if (v.startsWith("0")) {
    v = `+${cc}${v.slice(1)}`;
  } else if (v.startsWith(cc)) {
    v = `+${v}`;
  } else {
    return null;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(v)) return null;
  // Rwandan numbers are +250 followed by exactly 9 digits.
  if (v.startsWith("+250") && !/^\+250\d{9}$/.test(v)) return null;
  return v;
};

/** Login identifier: an email address, otherwise a phone number. */
export const parseIdentifier = (
  raw: string
): { email: string } | { phone: string } | null => {
  const value = raw.trim();
  if (value.includes("@")) return { email: normalizeEmail(value) };
  const phone = normalizePhone(value);
  return phone ? { phone } : null;
};

/** Who may create which roles (a user can only create roles below their own). */
export const CREATABLE_ROLES: Record<UserRole, readonly UserRole[]> = {
  SUPER_ADMIN: [],
  PARKING_OWNER: ["MANAGER", "ATTENDANT", "CASHIER"],
  MANAGER: ["ATTENDANT", "CASHIER"],
  ATTENDANT: [],
  CASHIER: [],
};

/** Throws if the account (or its organization) may not sign in / use the API. */
export const assertAccountUsable = (
  user: Pick<User, "status">,
  organization: Pick<Organization, "status"> | null
): void => {
  if (user.status !== "ACTIVE") {
    throw new AppError(ERROR_CODES.ACCOUNT_DISABLED);
  }
  if (organization && organization.status !== "ACTIVE") {
    throw new AppError(ERROR_CODES.ORGANIZATION_SUSPENDED);
  }
};

/** Maps a Postgres unique-violation on users.email / users.phone to a 409. */
export const toConflictError = (err: unknown): AppError | null => {
  const pgErr = ((err as { cause?: unknown } | null)?.cause ?? err) as {
    code?: string;
    constraint?: string;
  } | null;
  if (pgErr?.code !== "23505") return null;
  if (pgErr.constraint?.includes("phone")) {
    return new AppError(ERROR_CODES.PHONE_ALREADY_EXISTS);
  }
  if (pgErr.constraint?.includes("email")) {
    return new AppError(ERROR_CODES.EMAIL_ALREADY_EXISTS);
  }
  return null;
};

/** Strips secrets/internal columns before a user leaves the API. */
export const toPublicUser = (
  user: User,
  organization: Organization | null
): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  status: user.status,
  organizationId: user.organizationId,
  organization: organization
    ? {
        id: organization.id,
        name: organization.name,
        status: organization.status,
        currency: organization.currency,
      }
    : null,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});
