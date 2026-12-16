import { pgEnum, pgTable, uuid, varchar, integer, timestamp, char, index, uniqueIndex } from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";
import { parkingLots } from "./lot.schema";
import { users } from "./user.schema";

export const PHOTO_CAPTURE_TYPES = ["ENTRY", "EXIT"] as const;
export type PhotoCaptureType = (typeof PHOTO_CAPTURE_TYPES)[number];
export const photoCaptureTypeEnum = pgEnum("photo_capture_type", PHOTO_CAPTURE_TYPES);

export const vehiclePhotos = pgTable(
  "vehicle_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
    lotId: uuid("lot_id").notNull().references(() => parkingLots.id, { onDelete: "restrict" }),
    captureType: photoCaptureTypeEnum("capture_type").notNull(),
    objectKey: varchar("object_key", { length: 300 }).notNull(),
    contentType: varchar("content_type", { length: 60 }).notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    checksumSha256: char("checksum_sha256", { length: 64 }).notNull(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedReason: varchar("deleted_reason", { length: 200 }),
  },
  (table) => [
    uniqueIndex("vehicle_photos_object_key_idx").on(table.objectKey),
    index("vehicle_photos_org_created_at_idx").on(table.organizationId, table.createdAt),
    index("vehicle_photos_deleted_at_idx").on(table.deletedAt),
  ]
);

export type VehiclePhoto = typeof vehiclePhotos.$inferSelect;
export type NewVehiclePhoto = typeof vehiclePhotos.$inferInsert;
