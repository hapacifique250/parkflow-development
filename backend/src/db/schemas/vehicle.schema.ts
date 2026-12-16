import { pgEnum, pgTable, timestamp, uuid, varchar, index, uniqueIndex } from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";

export const VEHICLE_TYPES = ["CAR", "MOTORCYCLE", "TRUCK", "OTHER"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const vehicleTypeEnum = pgEnum("vehicle_type", VEHICLE_TYPES);

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    plateNumberNormalized: varchar("plate_number_normalized", { length: 20 }).notNull(),
    displayPlate: varchar("display_plate", { length: 40 }).notNull(),
    vehicleType: vehicleTypeEnum("vehicle_type").notNull(),
    ownerName: varchar("owner_name", { length: 160 }),
    ownerPhone: varchar("owner_phone", { length: 20 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("vehicles_organization_id_idx").on(t.organizationId),
    index("vehicles_organization_id_owner_phone_idx").on(t.organizationId, t.ownerPhone),
    uniqueIndex("vehicles_organization_id_plate_number_normalized_idx").on(
      t.organizationId,
      t.plateNumberNormalized
    ),
  ]
);

export type Vehicle = typeof vehicles.$inferSelect;
export type NewVehicle = typeof vehicles.$inferInsert;
