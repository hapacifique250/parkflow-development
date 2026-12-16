import { describe, expect, it } from "@jest/globals";
import {
  generateReceiptNumber,
  maskPhoneNumber,
  normalizeRwandaPhone,
  toMtnMsisdn,
} from "@/modules/payments/payment.utils.js";

describe("Payment utilities", () => {
  describe("normalizeRwandaPhone", () => {
    it("normalizes various Rwandan mobile formats to E.164", () => {
      expect(normalizeRwandaPhone("0788123456")).toBe("+250788123456");
      expect(normalizeRwandaPhone("788123456")).toBe("+250788123456");
      expect(normalizeRwandaPhone("250788123456")).toBe("+250788123456");
      expect(normalizeRwandaPhone("+250 788 123 456")).toBe("+250788123456");
      expect(normalizeRwandaPhone("0728123456")).toBe("+250728123456");
      expect(normalizeRwandaPhone("0738123456")).toBe("+250738123456");
    });

    it("rejects invalid or non-Rwandan phone numbers", () => {
      expect(() => normalizeRwandaPhone("")).toThrow();
      expect(() => normalizeRwandaPhone("07812345")).toThrow(); // too short
      expect(() => normalizeRwandaPhone("07812345678")).toThrow(); // too long
      expect(() => normalizeRwandaPhone("+12025550123")).toThrow(); // US number
      expect(() => normalizeRwandaPhone("078812345A")).toThrow(); // non-digit
    });
  });

  describe("toMtnMsisdn", () => {
    it("formats E.164 number to MTN MSISDN without the leading +", () => {
      expect(toMtnMsisdn("0788123456")).toBe("250788123456");
      expect(toMtnMsisdn("+250788123456")).toBe("250788123456");
      expect(toMtnMsisdn("788123456")).toBe("250788123456");
    });
  });

  describe("maskPhoneNumber", () => {
    it("masks middle digits of phone numbers", () => {
      expect(maskPhoneNumber("+250788123456")).toBe("+25078***3456");
      expect(maskPhoneNumber("250788123456")).toBe("250788**3456");
      expect(maskPhoneNumber("12345")).toBe("***");
    });
  });

  describe("generateReceiptNumber", () => {
    it("generates receipt numbers matching REC-YYYYMMDD-XXXXXX format", () => {
      const receiptNum = generateReceiptNumber(new Date("2026-11-10T12:00:00Z"));
      expect(receiptNum).toMatch(/^REC-20261110-[0-9A-F]{6}$/);
    });

    it("generates unique receipt numbers on successive calls", () => {
      const num1 = generateReceiptNumber();
      const num2 = generateReceiptNumber();
      expect(num1).not.toBe(num2);
    });
  });
});
