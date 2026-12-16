import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  index,
  check,
} from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";

export const USER_ROLES = [
  "SUPER_ADMIN",
  "PARKING_OWNER",
  "MANAGER",
  "ATTENDANT",
  "CASHIER",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const userRoleEnum = pgEnum("user_role", USER_ROLES);
export const userStatusEnum = pgEnum("user_status", USER_STATUSES);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** NULL only for SUPER_ADMIN (platform operator). */
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "restrict",
    }),
    name: varchar("name", { length: 100 }).notNull(),
    /** Stored trimmed + lower-cased. */
    email: varchar("email", { length: 255 }).unique(),
    /** Stored in E.164 format (+250788123456). */
    phone: varchar("phone", { length: 20 }).unique(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull(),
    status: userStatusEnum("status").notNull().default("ACTIVE"),

    // --- brute-force protection ---
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),

    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Access tokens issued before this moment are rejected. */
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("users_organization_id_idx").on(t.organizationId),
    check("users_contact_check", sql`${t.email} IS NOT NULL OR ${t.phone} IS NOT NULL`),
    check(
      "users_role_org_check",
      sql`(${t.role} = 'SUPER_ADMIN') = (${t.organizationId} IS NULL)`
    ),
  ]
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
