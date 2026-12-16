import type { ParkingLot } from "@/db/schemas/lot.schema.js";

/**
 * Checks whether a given parking lot is in ACTIVE status.
 */
export const isLotActive = (lot: ParkingLot): boolean => lot.status === "ACTIVE";

/**
 * Normalizes lot input values (e.g. trimming strings).
 */
export const normalizeLotName = (name: string): string => name.trim();

