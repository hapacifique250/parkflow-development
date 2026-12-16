import { z } from "zod";
import type { ParkingLot } from "@/db/schemas/lot.schema.js";

/**
 * Validates path parameters containing :lotId
 */
export const LotIdParamSchema = z
  .object({
    lotId: z.string().uuid("Invalid parking lot ID format"),
  })
  .strict();

export type LotIdParam = z.infer<typeof LotIdParamSchema>;

/**
 * Payload to create a new parking lot (PARKING_OWNER only).
 */
export const CreateLotSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Parking lot name is required")
      .max(160, "Parking lot name cannot exceed 160 characters"),
    address: z
      .string()
      .trim()
      .max(255, "Address cannot exceed 255 characters")
      .optional()
      .nullable(),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  })
  .strict();

export type CreateLotInput = z.infer<typeof CreateLotSchema>;

/**
 * Payload to update a parking lot (PARKING_OWNER only)
 */
export const UpdateLotSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Parking lot name cannot be empty")
      .max(160, "Parking lot name cannot exceed 160 characters")
      .optional(),
    address: z
      .string()
      .trim()
      .max(255, "Address cannot exceed 255 characters")
      .nullable()
      .optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided to update",
  });

export type UpdateLotInput = z.infer<typeof UpdateLotSchema>;

/**
 * Aggregated slot status counts for a parking lot
 */
export interface LotSlotCounts {
  total: number;
  available: number;
  occupied: number;
  outOfService: number;
}

/**
 * Lot record enriched with real-time slot occupancy counts
 */
export interface LotWithCounts extends ParkingLot {
  slotCounts: LotSlotCounts;
}

/**
 * Operational context passed from HTTP request (e.g. client IP)
 */
export interface AuditContext {
  ip?: string;
  userAgent?: string;
}
