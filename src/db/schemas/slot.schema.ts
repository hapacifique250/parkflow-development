import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  integer,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { parkingLots } from "./lot.schema";

export const SLOT_VEHICLE_TYPES = [
  "CAR",
  "MOTORCYCLE",
  "TRUCK",
  "ANY",
] as const;
export type SlotVehicleType = (typeof SLOT_VEHICLE_TYPES)[number];

export const SLOT_STATUSES = [
  "AVAILABLE",
  "OCCUPIED",
  "OUT_OF_SERVICE",
] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const slotVehicleTypeEnum = pgEnum(
  "slot_vehicle_type",
  SLOT_VEHICLE_TYPES
);
export const slotStatusEnum = pgEnum("slot_status", SLOT_STATUSES);

/**
 * Individual parking slots within a parking lot.
 */
export const parkingSlots = pgTable(
  "parking_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => parkingLots.id, { onDelete: "restrict" }),
    slotNumber: varchar("slot_number", { length: 60 }).notNull(),
    vehicleType: slotVehicleTypeEnum("vehicle_type").notNull().default("ANY"),
    status: slotStatusEnum("status").notNull().default("AVAILABLE"),
    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("parking_slots_lot_id_slot_number_idx").on(t.lotId, t.slotNumber),
    index("parking_slots_lot_id_status_idx").on(t.lotId, t.status),
  ]
);

export type ParkingSlot = typeof parkingSlots.$inferSelect;
export type NewParkingSlot = typeof parkingSlots.$inferInsert;
