import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  timestamp,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";
import { users } from "./user.schema";

export const LOT_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type LotStatus = (typeof LOT_STATUSES)[number];

export const lotStatusEnum = pgEnum("lot_status", LOT_STATUSES);

/**
 * Physical parking lots managed by an organization.
 */
export const parkingLots = pgTable(
  "parking_lots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 160 }).notNull(),
    address: varchar("address", { length: 255 }),
    status: lotStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("parking_lots_organization_id_idx").on(t.organizationId)]
);

export type ParkingLot = typeof parkingLots.$inferSelect;
export type NewParkingLot = typeof parkingLots.$inferInsert;

/**
 * Mapping of staff members (ATTENDANT, CASHIER, and MANAGER if assigned)
 * to physical parking lots they are permitted to operate.
 */
export const userLotAssignments = pgTable(
  "user_lot_assignments",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => parkingLots.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lotId] }),
    index("user_lot_assignments_lot_id_idx").on(t.lotId),
  ]
);

export type UserLotAssignment = typeof userLotAssignments.$inferSelect;
export type NewUserLotAssignment = typeof userLotAssignments.$inferInsert;
