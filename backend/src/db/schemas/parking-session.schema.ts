import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";
import { parkingLots } from "./lot.schema";
import { parkingSlots } from "./slot.schema";
import { vehicles } from "./vehicle.schema";
import { pricingRules } from "./pricing-rule.schema";
import { users } from "./user.schema";
import { vehiclePhotos } from "./vehicle-photo.schema";

export const SESSION_STATUSES = [
  "ACTIVE",
  "EXIT_PENDING",
  "PAYMENT_PENDING",
  "PAYMENT_FAILED",
  "DISPUTED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** A session in one of these states no longer holds its slot. */
export const TERMINAL_SESSION_STATUSES = ["COMPLETED", "CANCELLED"] as const;

export const sessionStatusEnum = pgEnum("session_status", SESSION_STATUSES);

/**
 * One vehicle visit: entry -> (exit pending) -> payment -> completed.
 * Money is stored as integer units (whole RWF), same convention as pricing_rules.
 */
export const parkingSessions = pgTable(
  "parking_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => parkingLots.id, { onDelete: "restrict" }),
    slotId: uuid("slot_id")
      .notNull()
      .references(() => parkingSlots.id, { onDelete: "restrict" }),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    ticketNumber: varchar("ticket_number", { length: 40 }).notNull(),
    entryTime: timestamp("entry_time", { withTimezone: true, mode: "date" }).notNull(),
    entryPhotoId: uuid("entry_photo_id")
      .notNull()
      .references(() => vehiclePhotos.id, { onDelete: "restrict" }),
    exitTime: timestamp("exit_time", { withTimezone: true, mode: "date" }),
    exitPhotoId: uuid("exit_photo_id").references(() => vehiclePhotos.id, { onDelete: "restrict" }),
    durationMinutes: integer("duration_minutes"),
    amountDue: integer("amount_due"),
    pricingRuleId: uuid("pricing_rule_id").references(() => pricingRules.id, {
      onDelete: "restrict",
    }),
    /** Fee calculation as stored at checkout (rule fields + breakdown), JSON-safe. */
    pricingSnapshot: jsonb("pricing_snapshot").$type<Record<string, unknown>>(),
    status: sessionStatusEnum("status").notNull().default("ACTIVE"),
    /** Reason for a manual completion or a cancellation. */
    closeReason: varchar("close_reason", { length: 500 }),
    /** Client-supplied Idempotency-Key for the entry request (unique per organization). */
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    closedBy: uuid("closed_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("parking_sessions_org_ticket_number_idx").on(t.organizationId, t.ticketNumber),
    uniqueIndex("parking_sessions_entry_photo_id_idx").on(t.entryPhotoId),
    uniqueIndex("parking_sessions_exit_photo_id_idx").on(t.exitPhotoId),
    // NULLs are distinct in Postgres, so sessions without a key never collide.
    uniqueIndex("parking_sessions_org_idempotency_key_idx").on(t.organizationId, t.idempotencyKey),
    // Database-level guards behind the row lock: at most one non-terminal session per slot / vehicle.
    uniqueIndex("parking_sessions_open_slot_idx")
      .on(t.slotId)
      .where(sql`${t.status} NOT IN ('COMPLETED', 'CANCELLED')`),
    uniqueIndex("parking_sessions_open_vehicle_idx")
      .on(t.vehicleId)
      .where(sql`${t.status} NOT IN ('COMPLETED', 'CANCELLED')`),
    index("parking_sessions_lot_id_status_idx").on(t.lotId, t.status),
    index("parking_sessions_org_entry_time_idx").on(t.organizationId, t.entryTime),
    index("parking_sessions_vehicle_id_idx").on(t.vehicleId),
    index("parking_sessions_slot_id_idx").on(t.slotId),
    check("parking_sessions_amount_due_nonnegative", sql`${t.amountDue} IS NULL OR ${t.amountDue} >= 0`),
    check("parking_sessions_duration_nonnegative", sql`${t.durationMinutes} IS NULL OR ${t.durationMinutes} >= 0`),
    check("parking_sessions_exit_after_entry", sql`${t.exitTime} IS NULL OR ${t.exitTime} >= ${t.entryTime}`),
  ]
);

/**
 * Per-organization, per-day ticket sequence. Incremented with a single atomic upsert,
 * so it is concurrency-safe and rolls back together with a failed entry (no gaps).
 */
export const ticketCounters = pgTable(
  "ticket_counters",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    ticketDate: date("ticket_date", { mode: "string" }).notNull(),
    lastValue: integer("last_value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.ticketDate] })]
);

export type ParkingSession = typeof parkingSessions.$inferSelect;
export type NewParkingSession = typeof parkingSessions.$inferInsert;
