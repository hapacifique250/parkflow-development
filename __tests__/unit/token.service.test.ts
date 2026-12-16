import { describe, it, expect } from "@jest/globals";
import jwt from "jsonwebtoken";
import {
  signAccessToken,
  verifyAccessToken,
  generateOpaqueToken,
  hashToken,
} from "@/shared/services/token.service.js";

const user = { id: "11111111-1111-1111-1111-111111111111", organizationId: "org-1", role: "CASHIER" as const };

describe("token.service", () => {
  it("round-trips an access token", () => {
    const claims = verifyAccessToken(signAccessToken(user));
    expect(claims.sub).toBe(user.id);
    expect(claims.org).toBe("org-1");
    expect(claims.role).toBe("CASHIER");
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it("rejects a tampered token", () => {
    const token = signAccessToken(user);
    const tampered = token.slice(0, -2) + (token.endsWith("aa") ? "bb" : "aa");
    expect(() => verifyAccessToken(tampered)).toThrow(expect.objectContaining({ code: "INVALID_TOKEN" }));
  });

  it("rejects a token signed with another secret", () => {
    const forged = jwt.sign({ role: "PARKING_OWNER" }, "x".repeat(40), {
      subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients",
    });
    expect(() => verifyAccessToken(forged)).toThrow(expect.objectContaining({ code: "INVALID_TOKEN" }));
  });

  it("rejects alg=none tokens", () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ sub: user.id, role: "PARKING_OWNER", iat: 1, exp: 9999999999 })).toString("base64url");
    expect(() => verifyAccessToken(`${header}.${body}.`)).toThrow(expect.objectContaining({ code: "INVALID_TOKEN" }));
  });

  it("reports expired tokens distinctly", () => {
    const secret = process.env.JWT_ACCESS_SECRET as string;
    const expired = jwt.sign({ org: null, role: "CASHIER" }, secret, {
      subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients", expiresIn: -10,
    });
    expect(() => verifyAccessToken(expired)).toThrow(expect.objectContaining({ code: "TOKEN_EXPIRED" }));
  });

  it("rejects tokens with an unknown role", () => {
    const secret = process.env.JWT_ACCESS_SECRET as string;
    const bad = jwt.sign({ org: null, role: "GOD" }, secret, {
      subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients", expiresIn: 60,
    });
    expect(() => verifyAccessToken(bad)).toThrow(expect.objectContaining({ code: "INVALID_TOKEN" }));
  });

  it("generates unique opaque tokens whose hash matches hashToken()", () => {
    const a = generateOpaqueToken();
    const b = generateOpaqueToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(60);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
