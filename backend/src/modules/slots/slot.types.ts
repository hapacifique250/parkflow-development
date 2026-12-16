import { z } from "zod";
import type { ParkingSlot } from "@/db/schemas/slot.schema.js";
import type { ParkingLot } from "@/db/schemas/lot.schema.js";

/**
 * Validates path parameters containing :slotId
 */
export const SlotIdParamSchema = z
  .object({
    slotId: z.string().uuid("Invalid parking slot ID format"),
  })
  .strict();

export type SlotIdParam = z.infer<typeof SlotIdParamSchema>;

/**
 * Query filters for listing slots in a parking lot
 */
export const ListSlotsQuerySchema = z
  .object({
    status: z.enum(["AVAILABLE", "OCCUPIED", "OUT_OF_SERVICE"]).optional(),
    vehicleType: z.enum(["CAR", "MOTORCYCLE", "TRUCK", "ANY"]).optional(),
  })
  .strict();

export type ListSlotsQuery = z.infer<typeof ListSlotsQuerySchema>;

/**
 * Payload to create a single parking slot (PARKING_OWNER, MANAGER)
 */
export const CreateSlotSchema = z
  .object({
    slotNumber: z
      .string()
      .trim()
      .min(1, "Slot number is required")
      .max(60, "Slot number cannot exceed 60 characters"),
    vehicleType: z
      .enum(["CAR", "MOTORCYCLE", "TRUCK", "ANY"])
      .default("ANY"),
  })
  .strict();

export type CreateSlotInput = z.infer<typeof CreateSlotSchema>;

/**
 * Payload to bulk create parking slots (PARKING_OWNER, MANAGER)
 * Max 500 per request.
 */
export const BulkCreateSlotsSchema = z
  .object({
    prefix: z
      .string()
      .trim()
      .max(20, "Prefix cannot exceed 20 characters")
      .optional()
      .default(""),
    start: z
      .number({ message: "Start must be a number" })
      .int("Start must be an integer")
      .min(0, "Start must be non-negative"),
    count: z
      .number({ message: "Count must be a number" })
      .int("Count must be an integer")
      .min(1, "Count must be at least 1")
      .max(500, "Cannot create more than 500 slots at once"),
    padLength: z
      .number()
      .int("Padding length must be an integer")
      .min(1, "Padding length must be at least 1")
      .max(10, "Padding length cannot exceed 10")
      .optional(),
    vehicleType: z
      .enum(["CAR", "MOTORCYCLE", "TRUCK", "ANY"])
      .default("ANY"),
  })
  .strict();

export type BulkCreateSlotsInput = z.infer<typeof BulkCreateSlotsSchema>;

/**
 * Payload to update a parking slot (PARKING_OWNER, MANAGER)
 */
export const UpdateSlotSchema = z
  .object({
    slotNumber: z
      .string()
      .trim()
      .min(1, "Slot number cannot be empty")
      .max(60, "Slot number cannot exceed 60 characters")
      .optional(),
    vehicleType: z
      .enum(["CAR", "MOTORCYCLE", "TRUCK", "ANY"])
      .optional(),
    status: z
      .enum(["AVAILABLE", "OCCUPIED", "OUT_OF_SERVICE"])
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided to update",
  });

export type UpdateSlotInput = z.infer<typeof UpdateSlotSchema>;

/**
 * Summary counts of parking slots by status in a lot
 */
export interface SlotSummaryCounts {
  total: number;
  available: number;
  occupied: number;
  outOfService: number;
}

/**
 * Slot record joined with its parent lot
 */
export interface SlotWithLot extends ParkingSlot {
  lot: ParkingLot;
}

/**
 * Standard slot listing response payload
 */
export interface ListSlotsResult {
  summary: SlotSummaryCounts;
  slots: ParkingSlot[];
}
