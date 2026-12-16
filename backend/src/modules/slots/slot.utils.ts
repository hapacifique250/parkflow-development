import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { SlotStatus } from "@/db/schemas/slot.schema.js";
import type { Tx } from "@/types/db.t.js";

export interface GenerateSlotNumbersOptions {
  prefix?: string;
  start: number;
  count: number;
  padLength?: number;
}

/**
 * Generates an array of slot numbers based on prefix, start index, count, and padding length.
 *
 * @example
 * generateSlotNumbers({ prefix: "A-", start: 1, count: 3, padLength: 3 })
 * // returns ["A-001", "A-002", "A-003"]
 */
export const generateSlotNumbers = (
  options: GenerateSlotNumbersOptions
): string[] => {
  const { prefix = "", start, count, padLength } = options;

  if (count < 1 || count > 500) {
    throw new AppError(
      ERROR_CODES.VALIDATION_FAILED,
      "Slot count must be between 1 and 500"
    );
  }

  if (start < 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_FAILED,
      "Slot start index must be non-negative"
    );
  }

  const slotNumbers: string[] = [];
  for (let i = 0; i < count; i++) {
    const num = start + i;
    const padded = padLength
      ? String(num).padStart(padLength, "0")
      : String(num);
    slotNumbers.push(`${prefix}${padded}`);
  }

  return slotNumbers;
};

/**
 * Evaluates whether a manual status transition is allowed for a slot.
 *
 * Rules:
 * - OCCUPIED is reserved for the parking session engine.
 * - An OCCUPIED slot cannot be changed manually to any status.
 * - A slot cannot be changed manually to OCCUPIED.
 * - Only AVAILABLE <-> OUT_OF_SERVICE transitions are permitted manually.
 */
export const isValidManualSlotStatusTransition = (
  currentStatus: SlotStatus,
  targetStatus: SlotStatus
): boolean => {
  if (currentStatus === "OCCUPIED" || targetStatus === "OCCUPIED") {
    return false;
  }

  if (currentStatus === "AVAILABLE" && targetStatus === "OUT_OF_SERVICE") {
    return true;
  }

  if (currentStatus === "OUT_OF_SERVICE" && targetStatus === "AVAILABLE") {
    return true;
  }

  if (currentStatus === targetStatus) {
    return true;
  }

  return false;
};

/**
 * Checks whether a parking slot has any associated historical parking sessions.
 *
 * NOTE: The parking_sessions table is scheduled for a subsequent module.
 * This placeholder currently returns false and will query parking_sessions once migrated.
 */
export const hasSlotSessionHistory = async (
  slotId: string,
  tx?: Tx
): Promise<boolean> => {
  void slotId;
  void tx;
  return false;
};
