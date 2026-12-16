import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";

/**
 * the parking-session service is now the only writer of the `vehicles` table.
 *
 * Pure functions (no config / DB) so they can be unit-tested without environment setup.
 */

/** Uppercase and strip spaces, dashes and dots: "rad 123-a" -> "RAD123A". */
export const normalizePlate = (input: string): string => {
  const normalized = input.trim().toUpperCase().replace(/[\s.-]/g, "");
  if (!/^[A-Z0-9]{1,20}$/.test(normalized)) {
    throw new AppError(ERROR_CODES.INVALID_PLATE_NUMBER);
  }
  return normalized;
};

/** Human-readable plate kept for display: trimmed, uppercase, single spaces. */
export const displayPlate = (input: string): string =>
  input.trim().toUpperCase().replace(/\s+/g, " ");

/**
 * Normalizes a Rwandan mobile number to E.164 ("+2507XXXXXXXX").
 * Accepts "078XXXXXXX", "78XXXXXXX", "25078XXXXXXX" and "+250 78X XXX XXX".
 */
export const normalizePhone = (input: string, countryCode: string = "250"): string => {
  let value = input.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(value)) {
    throw new AppError(ERROR_CODES.INVALID_PHONE_NUMBER);
  }

  if (value.startsWith("+")) {
    value = value.slice(1);
    if (!value.startsWith(countryCode)) {
      throw new AppError(ERROR_CODES.INVALID_PHONE_NUMBER);
    }
  } else if (value.startsWith(countryCode)) {
    // Already in international format without the leading plus.
  } else if (value.startsWith("0")) {
    value = `${countryCode}${value.slice(1)}`;
  } else if (/^7\d{8}$/.test(value)) {
    value = `${countryCode}${value}`;
  } else {
    throw new AppError(ERROR_CODES.INVALID_PHONE_NUMBER);
  }

  if (!new RegExp(`^${countryCode}7\\d{8}$`).test(value)) {
    throw new AppError(ERROR_CODES.INVALID_PHONE_NUMBER);
  }
  return `+${value}`;
};
