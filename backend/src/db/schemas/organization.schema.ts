import { pgTable, pgEnum, uuid, varchar, timestamp } from "drizzle-orm/pg-core";

export const ORGANIZATION_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const organizationStatusEnum = pgEnum(
  "organization_status",
  ORGANIZATION_STATUSES
);

/**
 * A parking company / tenant. Every non-platform user belongs to exactly one.
 */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 150 }).notNull(),
  status: organizationStatusEnum("status").notNull().default("ACTIVE"),
  currency: varchar("currency", { length: 3 }).notNull().default("RWF"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
