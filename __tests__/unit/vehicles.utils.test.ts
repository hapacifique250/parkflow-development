import { describe, expect, it } from "@jest/globals";
import {
  displayPlate,
  normalizePhone,
  normalizePlate,
} from "@/modules/vehicles/vehicles.utils.js";

describe("vehicle normalization utilities", () => {
  it("normalizes plate case, spaces, dashes, and dots", () => {
    expect(normalizePlate(" rad 123 a ")).toBe("RAD123A");
    expect(normalizePlate("R.A-D 123")).toBe("RAD123");
    expect(displayPlate("  rad   123 a ")).toBe("RAD 123 A");
  });

  it("rejects empty, overlong, and non-alphanumeric normalized plates", () => {
    for (const value of ["", " . - ", "123456789012345678901", "RAD/123", "A_1"]) {
      expect(() => normalizePlate(value)).toThrow();
    }
    expect(normalizePlate("12345678901234567890")).toBe("12345678901234567890");
  });

  it("normalizes supported Rwandan mobile formats to E.164", () => {
    expect(normalizePhone("0781234567")).toBe("+250781234567");
    expect(normalizePhone("78 123 4567")).toBe("+250781234567");
    expect(normalizePhone("+250 78 123 4567")).toBe("+250781234567");
    expect(normalizePhone("250781234567")).toBe("+250781234567");
  });

  it("rejects malformed or non-Rwandan phone numbers", () => {
    for (const value of [
      "",
      "078123456",
      "07812345678",
      "+442079460958",
      "07812345AB",
      "25078123456",
    ]) {
      expect(() => normalizePhone(value)).toThrow();
    }
  });
});
