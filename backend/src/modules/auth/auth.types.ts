import { z } from "zod";
import type { OrganizationStatus } from "@/db/schemas/organization.schema.js";
import type { UserRole, UserStatus } from "@/db/schemas/user.schema.js";
import { normalizeEmail, normalizePhone } from "./auth.utils.js";

/**
 * 1. FIELD BUILDING BLOCKS
 */
const emailField = z
  .string()
  .trim()
  .max(255, "Email is too long")
  .pipe(z.email("Invalid email address"))
  .transform(normalizeEmail);

const phoneField = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Invalid phone number" });
      return z.NEVER;
    }
    return phone;
  });

/** bcrypt only uses the first 72 bytes, so cap there to avoid silent truncation. */
const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(64, "Password must be at most 64 characters")
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72, "Password is too long")
  .refine(
    (v) => /[A-Za-z]/.test(v) && /\d/.test(v),
    "Password must contain at least one letter and one number"
  );

const nameField = z.string().trim().min(2, "Name is too short").max(100, "Name is too long");

/**
 * 2. INPUT SCHEMAS (validated in the controller)
 */
export const RegisterSchema = z.object({
  organizationName: z.string().trim().min(2, "Organization name is too short").max(150),
  name: nameField,
  email: emailField,
  phone: phoneField.optional(),
  password: passwordField,
});

export const LoginSchema = z.object({
  /** Email address or phone number. */
  identifier: z.string().trim().min(3, "Email or phone is required").max(255),
  // No complexity rules on login: never reveal the policy to an attacker.
  password: z.string().min(1, "Password is required").max(128),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(20, "Invalid refresh token").max(512),
});

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(128),
    newPassword: passwordField,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "New password must be different from the current password",
    path: ["newPassword"],
  });

export const ForgotPasswordSchema = z.object({ email: emailField });

export const ResetPasswordSchema = z.object({
  token: z.string().min(20, "Invalid reset token").max(512),
  newPassword: passwordField,
});

export const STAFF_ROLES = ["MANAGER", "ATTENDANT", "CASHIER"] as const;

export const CreateStaffSchema = z
  .object({
    name: nameField,
    email: emailField.optional(),
    phone: phoneField.optional(),
    password: passwordField,
    role: z.enum(STAFF_ROLES),
  })
  .refine((v) => v.email || v.phone, {
    message: "Provide an email or a phone number",
    path: ["email"],
  });

/**
 * 3. TYPES (for service and repo)
 */
export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type RefreshTokenInput = z.infer<typeof RefreshTokenSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;
export type CreateStaffInput = z.infer<typeof CreateStaffSchema>;

/** Request metadata stored alongside refresh tokens. */
export interface AuthContext {
  ip?: string;
  userAgent?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  /** Access-token lifetime in seconds. */
  expiresIn: number;
}

/**
 * 4. RESPONSE SHAPES
 */
export interface PublicOrganization {
  id: string;
  name: string;
  status: OrganizationStatus;
  currency: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  organizationId: string | null;
  organization: PublicOrganization | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}
