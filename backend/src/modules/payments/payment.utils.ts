import crypto from "node:crypto";
import { normalizePhone } from "@/utils/vehicle-identity.js";

const RWANDA_COUNTRY_CODE = "250";

/**
 * Normalizes a Rwandan mobile number to E.164 format (+2507XXXXXXXX).
 */
export const normalizeRwandaPhone = (input: string): string => {
  return normalizePhone(input, RWANDA_COUNTRY_CODE);
};

/**
 * Formats a phone number for the MTN MoMo MSISDN field (without the leading +).
 * E.g., "+250788123456" -> "250788123456"
 */
export const toMtnMsisdn = (phone: string): string => {
  const normalized = normalizeRwandaPhone(phone);
  return normalized.replace(/^\+/, "");
};

/**
 * Masks a phone number for safe display and logging.
 * E.g., "+250788123456" -> "+25078***3456"
 */
export const maskPhoneNumber = (phone: string): string => {
  const cleaned = phone.trim();
  if (cleaned.length < 8) {
    return "***";
  }
  const prefix = cleaned.slice(0, 6);
  const suffix = cleaned.slice(-4);
  const maskLength = Math.max(2, cleaned.length - 10);
  return `${prefix}${"*".repeat(maskLength)}${suffix}`;
};

/**
 * Generates a unique, human-friendly receipt number.
 * Format: REC-YYYYMMDD-XXXXXX (e.g., REC-20261110-9F4D2A)
 */
export const generateReceiptNumber = (date: Date = new Date()): string => {
  const dateStr = date.toISOString().slice(0, 10).replace(/-/g, "");
  const randomSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `REC-${dateStr}-${randomSuffix}`;
};
