import { describe, it, expect } from "@jest/globals";
import { hashPassword, verifyPassword } from "@/shared/services/password.service.js";
import { normalizePhone, parseIdentifier, toConflictError, CREATABLE_ROLES } from "@/modules/auth/auth.utils.js";
import {
  RegisterSchema,
  LoginSchema,
  ChangePasswordSchema,
  CreateStaffSchema,
} from "@/modules/auth/auth.types.js";
import { parseWith } from "@/utils/validate.js";

describe("normalizePhone", () => {
  it.each([
    ["0788123456", "+250788123456"],
    ["0788 123 456", "+250788123456"],
    ["+250 788-123-456", "+250788123456"],
    ["250788123456", "+250788123456"],
    ["00442079460958", "+442079460958"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(["", "abc", "123", "788123456", "+0123456789", "078812"])("rejects %p", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe("parseIdentifier", () => {
  it("treats strings with @ as emails (lower-cased)", () => {
    expect(parseIdentifier("  Owner@KCP.rw ")).toEqual({ email: "owner@kcp.rw" });
  });
  it("treats other strings as phones", () => {
    expect(parseIdentifier("0788123456")).toEqual({ phone: "+250788123456" });
  });
  it("returns null for garbage", () => {
    expect(parseIdentifier("hello")).toBeNull();
  });
});

describe("toConflictError", () => {
  it("maps unique violations (also when wrapped in .cause)", () => {
    const e = toConflictError({ cause: { code: "23505", constraint: "users_phone_unique" } });
    expect(e?.code).toBe("PHONE_ALREADY_EXISTS");
    expect(toConflictError({ code: "23505", constraint: "users_email_unique" })?.code).toBe("EMAIL_ALREADY_EXISTS");
  });
  it("ignores other errors", () => {
    expect(toConflictError(new Error("boom"))).toBeNull();
    expect(toConflictError({ code: "23503" })).toBeNull();
  });
});

describe("role hierarchy", () => {
  it("lets managers create only attendants and cashiers", () => {
    expect(CREATABLE_ROLES.MANAGER).toEqual(["ATTENDANT", "CASHIER"]);
    expect(CREATABLE_ROLES.ATTENDANT).toEqual([]);
    expect(CREATABLE_ROLES.PARKING_OWNER).not.toContain("PARKING_OWNER");
  });
});

describe("password service", () => {
  it("hashes and verifies", async () => {
    const hash = await hashPassword("Parking2026");
    expect(hash).not.toContain("Parking2026");
    expect(await verifyPassword("Parking2026", hash)).toBe(true);
    expect(await verifyPassword("parking2026", hash)).toBe(false);
  });
});

describe("validation schemas", () => {
  const valid = { organizationName: "KCP Ltd", name: "Jean", email: " Owner@KCP.rw ", phone: "0788123456", password: "Parking2026" };

  it("normalises email and phone on register", () => {
    const out = parseWith(RegisterSchema, valid);
    expect(out.email).toBe("owner@kcp.rw");
    expect(out.phone).toBe("+250788123456");
  });

  it.each([
    ["short", "Ab1"],
    ["no digit", "OnlyLettersHere"],
    ["no letter", "1234567890"],
    ["too long", "A1" + "x".repeat(70)],
  ])("rejects a weak password (%s)", (_label, password) => {
    expect(() => parseWith(RegisterSchema, { ...valid, password })).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED" })
    );
  });

  it("rejects a bad email and a bad phone", () => {
    expect(() => parseWith(RegisterSchema, { ...valid, email: "nope" })).toThrow();
    expect(() => parseWith(RegisterSchema, { ...valid, phone: "12" })).toThrow();
  });

  it("includes per-field details", () => {
    try {
      parseWith(RegisterSchema, { ...valid, email: "nope" });
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as { details: { field: string }[] }).details[0].field).toBe("email");
    }
  });

  it("does not apply the password policy on login", () => {
    expect(parseWith(LoginSchema, { identifier: "a@b.co", password: "x" }).password).toBe("x");
  });

  it("requires the new password to differ", () => {
    expect(() =>
      parseWith(ChangePasswordSchema, { currentPassword: "Parking2026", newPassword: "Parking2026" })
    ).toThrow();
  });

  it("staff needs a contact and cannot be an owner or super admin", () => {
    const base = { name: "Alice", password: "Parking2026", role: "CASHIER" };
    expect(() => parseWith(CreateStaffSchema, base)).toThrow();
    expect(parseWith(CreateStaffSchema, { ...base, phone: "0788000111" }).phone).toBe("+250788000111");
    expect(() => parseWith(CreateStaffSchema, { ...base, phone: "0788000111", role: "PARKING_OWNER" })).toThrow();
    expect(() => parseWith(CreateStaffSchema, { ...base, phone: "0788000111", role: "SUPER_ADMIN" })).toThrow();
  });
});
