import { sql } from "drizzle-orm";
import {
  check,
  char,
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";
import { parkingLots } from "./lot.schema";
import { users } from "./user.schema";

export const PRICING_VEHICLE_TYPES = ["CAR", "MOTORCYCLE", "TRUCK", "ANY"] as const;
export type PricingVehicleType = (typeof PRICING_VEHICLE_TYPES)[number];
export const pricingVehicleTypeEnum = pgEnum("pricing_vehicle_type", PRICING_VEHICLE_TYPES);

export const PRICING_RULE_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type PricingRuleStatus = (typeof PRICING_RULE_STATUSES)[number];
export const pricingRuleStatusEnum = pgEnum("pricing_rule_status", PRICING_RULE_STATUSES);

export const pricingRules = pgTable(
  "pricing_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => parkingLots.id, { onDelete: "restrict" }),
    vehicleType: pricingVehicleTypeEnum("vehicle_type").notNull(),
    gracePeriodMinutes: integer("grace_period_minutes").notNull().default(0),
    // Prices are integer minor units (whole RWF for RWF; never floating point).
    firstBlockMinutes: integer("first_block_minutes").notNull(),
    firstBlockPrice: integer("first_block_price").notNull(),
    additionalBlockMinutes: integer("additional_block_minutes").notNull(),
    additionalBlockPrice: integer("additional_block_price").notNull(),
    dailyMaxPrice: integer("daily_max_price"),
    currency: char("currency", { length: 3 }).notNull().default("RWF"),
    effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
    effectiveTo: timestamp("effective_to", { withTimezone: true }),
    status: pricingRuleStatusEnum("status").notNull().default("ACTIVE"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("pricing_rules_lot_vehicle_effective_from_idx").on(
      t.lotId,
      t.vehicleType,
      t.effectiveFrom
    ),
    index("pricing_rules_organization_id_idx").on(t.organizationId),
    check("pricing_rules_grace_period_nonnegative", sql`${t.gracePeriodMinutes} >= 0`),
    check("pricing_rules_first_block_minutes_positive", sql`${t.firstBlockMinutes} > 0`),
    check("pricing_rules_additional_block_minutes_positive", sql`${t.additionalBlockMinutes} > 0`),
    check("pricing_rules_first_block_price_nonnegative", sql`${t.firstBlockPrice} >= 0`),
    check("pricing_rules_additional_block_price_nonnegative", sql`${t.additionalBlockPrice} >= 0`),
    check(
      "pricing_rules_daily_max_price_check",
      sql`${t.dailyMaxPrice} IS NULL OR ${t.dailyMaxPrice} >= ${t.firstBlockPrice}`
    ),
    check(
      "pricing_rules_effective_window_check",
      sql`${t.effectiveTo} IS NULL OR ${t.effectiveTo} > ${t.effectiveFrom}`
    ),
    check("pricing_rules_version_positive", sql`${t.version} > 0`),
  ]
);

export const pricingRuleUsage = pgTable(
  "pricing_rule_usage",
  {
    pricingRuleId: uuid("pricing_rule_id")
      .primaryKey()
      .references(() => pricingRules.id, { onDelete: "restrict" }),
    firstUsedAt: timestamp("first_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("pricing_rule_usage_first_used_at_idx").on(t.firstUsedAt)]
);

export type PricingRule = typeof pricingRules.$inferSelect;
export type NewPricingRule = typeof pricingRules.$inferInsert;
