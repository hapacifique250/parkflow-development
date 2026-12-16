/**
 * End-to-end authentication tests against a REAL PostgreSQL database.
 *
 * Enable with:   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/parkflow_test npm test
 * (Use a throwaway database: tables are truncated between tests.)
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "@jest/globals";
import request from "supertest";
import jwt from "jsonwebtoken";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import app from "@/app.js";
import { db, pool } from "@/db/index.js";
import { users, organizations, passwordResetTokens, refreshTokens } from "@/db/schemas/index.js";
import { devOutbox } from "@/shared/services/mail.service.js";

const describeDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

const API = "/api/v1/auth";
const PASSWORD = "Parking2026";

const OWNER = {
  organizationName: "Kigali City Parking",
  name: "Jean Mugabo",
  email: "owner@kcp.rw",
  phone: "0788123456",
  password: PASSWORD,
};

type Tokens = { accessToken: string; refreshToken: string };

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

const registerOwner = async (overrides: Partial<typeof OWNER> = {}) => {
  const res = await request(app).post(`${API}/register`).send({ ...OWNER, ...overrides });
  expect(res.status).toBe(201);
  return { user: res.body.data.user, tokens: res.body.data.tokens as Tokens };
};

const login = (identifier: string, password = PASSWORD) =>
  request(app).post(`${API}/login`).send({ identifier, password });

const createStaff = (accessToken: string, body: Record<string, unknown>) =>
  request(app).post(`${API}/staff`).set(bearer(accessToken)).send(body);

describeDb("auth flow (PostgreSQL)", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE password_reset_tokens, refresh_tokens, users, organizations RESTART IDENTITY CASCADE`
    );
    devOutbox.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("register", () => {
    it("creates an organization + owner and signs them in", async () => {
      const { user, tokens } = await registerOwner();

      expect(user.role).toBe("PARKING_OWNER");
      expect(user.email).toBe("owner@kcp.rw");
      expect(user.phone).toBe("+250788123456");
      expect(user.organization).toMatchObject({ name: "Kigali City Parking", currency: "RWF", status: "ACTIVE" });
      expect(user).not.toHaveProperty("passwordHash");
      expect(tokens.accessToken).toBeTruthy();
      expect(tokens.refreshToken).toBeTruthy();

      const [row] = await db.select().from(users);
      expect(row.passwordHash).not.toContain(PASSWORD); // stored hashed
      expect(row.passwordHash.startsWith("$2")).toBe(true);
    });

    it("never stores refresh tokens in plain text", async () => {
      const { tokens } = await registerOwner();
      const rows = await db.select().from(refreshTokens);
      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).not.toBe(tokens.refreshToken);
      expect(rows[0].tokenHash).toHaveLength(64);
    });

    it("rejects duplicate email (case-insensitive) and duplicate phone with 409", async () => {
      await registerOwner();
      const dupEmail = await request(app)
        .post(`${API}/register`)
        .send({ ...OWNER, email: "OWNER@kcp.RW", phone: "0788999888" });
      expect(dupEmail.status).toBe(409);
      expect(dupEmail.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

      const dupPhone = await request(app)
        .post(`${API}/register`)
        .send({ ...OWNER, email: "other@kcp.rw", phone: "+250 788 123 456" });
      expect(dupPhone.status).toBe(409);
      expect(dupPhone.body.error.code).toBe("PHONE_ALREADY_EXISTS");
    });

    it("handles two simultaneous signups with the same email without a 500", async () => {
      const [a, b] = await Promise.all([
        request(app).post(`${API}/register`).send({ ...OWNER, phone: undefined }),
        request(app).post(`${API}/register`).send({ ...OWNER, phone: undefined }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await db.select().from(organizations)).toHaveLength(1); // loser rolled back
    });

    it("validates input with per-field details", async () => {
      const res = await request(app).post(`${API}/register`).send({ ...OWNER, password: "weak", email: "nope" });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_FAILED");
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(
        expect.arrayContaining(["email", "password"])
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("login", () => {
    it("works with email (any case) and phone (any format)", async () => {
      await registerOwner();
      for (const id of ["owner@kcp.rw", "  OWNER@KCP.RW ", "0788123456", "+250788123456", "0788 123 456"]) {
        const res = await login(id);
        expect(res.status).toBe(200);
        expect(res.body.data.tokens.tokenType).toBe("Bearer");
        expect(res.body.data.tokens.expiresIn).toBe(900);
        expect(res.body.data).not.toHaveProperty("user");
      }
    });

    it("gives the same answer for a wrong password and an unknown account", async () => {
      await registerOwner();
      const wrong = await login("owner@kcp.rw", "WrongPass1");
      const unknown = await login("ghost@kcp.rw", "WrongPass1");
      const garbage = await login("not-a-contact", "WrongPass1");
      for (const res of [wrong, unknown, garbage]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
        expect(res.body.error.message).toBe(wrong.body.error.message);
      }
    });

    it("updates lastLoginAt", async () => {
      await registerOwner();
      await db.update(users).set({ lastLoginAt: null });
      await login("owner@kcp.rw");
      const [row] = await db.select().from(users);
      expect(row.lastLoginAt).not.toBeNull();
    });

    it("locks the account after 5 failures — even for the right password — and unlocks later", async () => {
      await registerOwner();
      for (let i = 0; i < 5; i++) {
        expect((await login("owner@kcp.rw", "WrongPass1")).status).toBe(401);
      }
      const locked = await login("owner@kcp.rw"); // correct password
      expect(locked.status).toBe(429);
      expect(locked.body.error.code).toBe("ACCOUNT_LOCKED");
      expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(0);

      await db.update(users).set({ lockedUntil: new Date(Date.now() - 1000) }); // lock expires
      expect((await login("owner@kcp.rw")).status).toBe(200);
    });

    it("counts concurrent failures atomically", async () => {
      await registerOwner();
      await Promise.all(Array.from({ length: 5 }, () => login("owner@kcp.rw", "WrongPass1")));
      expect((await login("owner@kcp.rw")).status).toBe(429);
    });

    it("a successful login resets the failure counter", async () => {
      await registerOwner();
      for (let i = 0; i < 4; i++) await login("owner@kcp.rw", "WrongPass1");
      expect((await login("owner@kcp.rw")).status).toBe(200);
      for (let i = 0; i < 4; i++) await login("owner@kcp.rw", "WrongPass1");
      expect((await login("owner@kcp.rw")).status).toBe(200); // 4+4 failures, but never 5 in a row
    });

    it("blocks inactive users and suspended organizations (only after the password is proven)", async () => {
      await registerOwner();

      await db.update(users).set({ status: "INACTIVE" });
      const disabled = await login("owner@kcp.rw");
      expect(disabled.status).toBe(403);
      expect(disabled.body.error.code).toBe("ACCOUNT_DISABLED");
      expect((await login("owner@kcp.rw", "WrongPass1")).status).toBe(401); // no status leak

      await db.update(users).set({ status: "ACTIVE" });
      await db.update(organizations).set({ status: "SUSPENDED" });
      const suspended = await login("owner@kcp.rw");
      expect(suspended.status).toBe(403);
      expect(suspended.body.error.code).toBe("ORGANIZATION_SUSPENDED");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("access token / me", () => {
    it("returns the current user", async () => {
      const { tokens } = await registerOwner();
      const res = await request(app).get(`${API}/me`).set(bearer(tokens.accessToken));
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe("owner@kcp.rw");
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash/);
    });

    it.each([
      ["no header", undefined],
      ["wrong scheme", "Basic abc"],
      ["garbage token", "Bearer not.a.jwt"],
    ])("rejects %s with 401", async (_label, header) => {
      const req = request(app).get(`${API}/me`);
      if (header) req.set("Authorization", header);
      expect((await req).status).toBe(401);
    });

    it("rejects an expired token with TOKEN_EXPIRED", async () => {
      const { user } = await registerOwner();
      const expired = jwt.sign({ org: user.organizationId, role: user.role }, process.env.JWT_ACCESS_SECRET as string, {
        subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients", expiresIn: -5,
      });
      const res = await request(app).get(`${API}/me`).set(bearer(expired));
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("TOKEN_EXPIRED");
    });

    it("blocks a still-valid token the moment the user is deactivated", async () => {
      const { tokens } = await registerOwner();
      await db.update(users).set({ status: "INACTIVE" });
      const res = await request(app).get(`${API}/me`).set(bearer(tokens.accessToken));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
    });

    it("ignores a role claim that no longer matches the database", async () => {
      const { user } = await registerOwner();
      // forge-by-valid-signature: token claims CASHIER, DB says PARKING_OWNER -> DB wins
      const token = jwt.sign({ org: user.organizationId, role: "CASHIER" }, process.env.JWT_ACCESS_SECRET as string, {
        subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients", expiresIn: 60,
      });
      const res = await createStaff(token, { name: "Alice", phone: "0788000111", password: PASSWORD, role: "CASHIER" });
      expect(res.status).toBe(201); // owner permissions come from the DB, not the token
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("refresh tokens", () => {
    it("rotates: returns a new pair and the old refresh token stops working", async () => {
      const { tokens } = await registerOwner();
      const res = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      expect(res.status).toBe(200);
      const next = res.body.data.tokens as Tokens;
      expect(next.refreshToken).not.toBe(tokens.refreshToken);

      expect((await request(app).get(`${API}/me`).set(bearer(next.accessToken))).status).toBe(200);
    });

    it("detects reuse of a rotated token and revokes the whole session", async () => {
      const { tokens } = await registerOwner();
      const first = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      const next = first.body.data.tokens as Tokens;

      const replay = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");

      // the legitimate newest token is dead too — the thief and the victim both must re-login
      const after = await request(app).post(`${API}/refresh`).send({ refreshToken: next.refreshToken });
      expect(after.status).toBe(401);

      expect((await login("owner@kcp.rw")).status).toBe(200); // a fresh login still works
    });

    it("lets exactly one of two simultaneous refreshes win", async () => {
      const { tokens } = await registerOwner();
      const [a, b] = await Promise.all([
        request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken }),
        request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 401]);
    });

    it("keeps separate devices independent", async () => {
      await registerOwner();
      const phone = (await login("owner@kcp.rw")).body.data.tokens as Tokens;
      const laptop = (await login("owner@kcp.rw")).body.data.tokens as Tokens;
      await request(app).post(`${API}/logout`).send({ refreshToken: phone.refreshToken });
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: laptop.refreshToken })).status).toBe(200);
    });

    it("rejects unknown, malformed and expired refresh tokens", async () => {
      const { tokens } = await registerOwner();
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: "x".repeat(60) })).status).toBe(401);
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: "short" })).status).toBe(400);
      expect((await request(app).post(`${API}/refresh`).send({})).status).toBe(400);

      await db.update(refreshTokens).set({ expiresAt: new Date(Date.now() - 1000) });
      const expired = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      expect(expired.status).toBe(401);
      expect(expired.body.error.code).toBe("REFRESH_TOKEN_INVALID");
    });

    it("refuses to refresh for a deactivated user and kills the session", async () => {
      const { tokens } = await registerOwner();
      await db.update(users).set({ status: "INACTIVE" });
      const res = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      expect(res.status).toBe(403);
      await db.update(users).set({ status: "ACTIVE" });
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken })).status).toBe(401);
    });

    it("picks up role changes on refresh", async () => {
      const { tokens } = await registerOwner();
      await db.update(users).set({ role: "MANAGER" });
      const res = await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken });
      const claims = jwt.decode(res.body.data.tokens.accessToken) as { role: string };
      expect(claims.role).toBe("MANAGER");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("logout", () => {
    it("revokes the session; the refresh token no longer works", async () => {
      const { tokens } = await registerOwner();
      const out = await request(app).post(`${API}/logout`).send({ refreshToken: tokens.refreshToken });
      expect(out.status).toBe(200);
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken })).status).toBe(401);
    });

    it("is idempotent and does not leak whether a token existed", async () => {
      const res = await request(app).post(`${API}/logout`).send({ refreshToken: "y".repeat(60) });
      expect(res.status).toBe(200);
    });

    it("logout-all signs out every device and requires authentication", async () => {
      await registerOwner();
      const a = (await login("owner@kcp.rw")).body.data.tokens as Tokens;
      const b = (await login("owner@kcp.rw")).body.data.tokens as Tokens;

      expect((await request(app).post(`${API}/logout-all`)).status).toBe(401);
      expect((await request(app).post(`${API}/logout-all`).set(bearer(a.accessToken))).status).toBe(200);

      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: a.refreshToken })).status).toBe(401);
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: b.refreshToken })).status).toBe(401);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("change password", () => {
    it("needs the right current password and a strong, different new one", async () => {
      const { tokens } = await registerOwner();
      const call = (body: object) =>
        request(app).post(`${API}/change-password`).set(bearer(tokens.accessToken)).send(body);

      const wrong = await call({ currentPassword: "Nope12345", newPassword: "NewPass2027" });
      expect(wrong.status).toBe(400);
      expect(wrong.body.error.code).toBe("CURRENT_PASSWORD_INCORRECT");
      expect((await call({ currentPassword: PASSWORD, newPassword: "weak" })).status).toBe(400);
      expect((await call({ currentPassword: PASSWORD, newPassword: PASSWORD })).status).toBe(400);
      expect((await request(app).post(`${API}/change-password`).send({})).status).toBe(401);
    });

    it("switches the password, signs out other devices and invalidates older access tokens", async () => {
      const { user, tokens } = await registerOwner();
      const other = (await login("owner@kcp.rw")).body.data.tokens as Tokens;

      // an access token minted a minute ago (before the change)
      const stale = jwt.sign(
        { org: user.organizationId, role: user.role, iat: Math.floor(Date.now() / 1000) - 60 },
        process.env.JWT_ACCESS_SECRET as string,
        { subject: user.id, issuer: "parkflow-api", audience: "parkflow-clients", expiresIn: 900 }
      );
      expect((await request(app).get(`${API}/me`).set(bearer(stale))).status).toBe(200);

      const res = await request(app)
        .post(`${API}/change-password`)
        .set(bearer(tokens.accessToken))
        .send({ currentPassword: PASSWORD, newPassword: "NewPass2027" });
      expect(res.status).toBe(200);
      const fresh = res.body.data.tokens as Tokens;

      expect((await request(app).get(`${API}/me`).set(bearer(stale))).status).toBe(401); // stale access token
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: other.refreshToken })).status).toBe(401);
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken })).status).toBe(401);

      // this device keeps working with the freshly issued pair
      expect((await request(app).get(`${API}/me`).set(bearer(fresh.accessToken))).status).toBe(200);
      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: fresh.refreshToken })).status).toBe(200);

      expect((await login("owner@kcp.rw", PASSWORD)).status).toBe(401);
      expect((await login("owner@kcp.rw", "NewPass2027")).status).toBe(200);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("forgot / reset password", () => {
    const tokenFromLastMail = () => {
      const mail = devOutbox[devOutbox.length - 1];
      return mail?.text.match(/token=([\w-]+)/)?.[1] as string;
    };
    const flush = () => new Promise((r) => setTimeout(r, 50)); // mail is sent in the background

    it("answers identically for known and unknown emails; only sends mail to real accounts", async () => {
      await registerOwner();
      const known = await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      const unknown = await request(app).post(`${API}/forgot-password`).send({ email: "ghost@kcp.rw" });
      await flush();

      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(unknown.body.message).toBe(known.body.message);
      expect(devOutbox).toHaveLength(1);
      expect(devOutbox[0].to).toBe("owner@kcp.rw");
    });

    it("stores only a hash of the reset token", async () => {
      await registerOwner();
      await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      const token = tokenFromLastMail();
      const [row] = await db.select().from(passwordResetTokens);
      expect(row.tokenHash).not.toBe(token);
      expect(row.tokenHash).toHaveLength(64);
    });

    it("resets the password once, signs out all sessions and clears lockout", async () => {
      const { tokens } = await registerOwner();
      for (let i = 0; i < 5; i++) await login("owner@kcp.rw", "WrongPass1");
      expect((await login("owner@kcp.rw")).status).toBe(429);

      await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      const token = tokenFromLastMail();

      const weak = await request(app).post(`${API}/reset-password`).send({ token, newPassword: "weak" });
      expect(weak.status).toBe(400);

      const ok = await request(app).post(`${API}/reset-password`).send({ token, newPassword: "Brand New 99" });
      expect(ok.status).toBe(200);

      const again = await request(app).post(`${API}/reset-password`).send({ token, newPassword: "Another Pass 1" });
      expect(again.status).toBe(400);
      expect(again.body.error.code).toBe("RESET_TOKEN_INVALID");

      expect((await request(app).post(`${API}/refresh`).send({ refreshToken: tokens.refreshToken })).status).toBe(401);
      expect((await login("owner@kcp.rw", PASSWORD)).status).toBe(401);
      expect((await login("owner@kcp.rw", "Brand New 99")).status).toBe(200); // lockout cleared
    });

    it("rejects expired and bogus tokens", async () => {
      await registerOwner();
      await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      const token = tokenFromLastMail();

      await db.update(passwordResetTokens).set({ expiresAt: new Date(Date.now() - 1000) });
      expect((await request(app).post(`${API}/reset-password`).send({ token, newPassword: "NewPass2027" })).status).toBe(400);
      expect((await request(app).post(`${API}/reset-password`).send({ token: "z".repeat(60), newPassword: "NewPass2027" })).status).toBe(400);
    });

    it("a newer request invalidates the previous link", async () => {
      await registerOwner();
      await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      const first = tokenFromLastMail();
      await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      const second = tokenFromLastMail();
      expect(second).not.toBe(first);

      expect((await request(app).post(`${API}/reset-password`).send({ token: first, newPassword: "NewPass2027" })).status).toBe(400);
      expect((await request(app).post(`${API}/reset-password`).send({ token: second, newPassword: "NewPass2027" })).status).toBe(200);
    });

    it("sends nothing for inactive accounts (but still answers 200)", async () => {
      await registerOwner();
      await db.update(users).set({ status: "INACTIVE" });
      const res = await request(app).post(`${API}/forgot-password`).send({ email: "owner@kcp.rw" });
      await flush();
      expect(res.status).toBe(200);
      expect(devOutbox).toHaveLength(0);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("staff accounts & role guard", () => {
    it("owner creates staff inside their own organization; staff can log in with a phone", async () => {
      const { user, tokens } = await registerOwner();
      const res = await createStaff(tokens.accessToken, { name: "Alice Cashier", phone: "0788000111", password: PASSWORD, role: "CASHIER" });
      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({ role: "CASHIER", organizationId: user.organizationId, phone: "+250788000111", status: "ACTIVE" });
      expect(res.body.data.user).not.toHaveProperty("passwordHash");

      const staff = await login("0788000111");
      expect(staff.status).toBe(200);
      expect(staff.body.data.user.role).toBe("CASHIER");
    });

    it("enforces the hierarchy: cashiers can't create anyone; managers can't create managers", async () => {
      const { tokens } = await registerOwner();
      await createStaff(tokens.accessToken, { name: "Mia Manager", email: "mia@kcp.rw", password: PASSWORD, role: "MANAGER" });
      await createStaff(tokens.accessToken, { name: "Alice Cashier", phone: "0788000111", password: PASSWORD, role: "CASHIER" });

      const manager = (await login("mia@kcp.rw")).body.data.tokens.accessToken as string;
      const cashier = (await login("0788000111")).body.data.tokens.accessToken as string;

      const byCashier = await createStaff(cashier, { name: "X Y", phone: "0788000222", password: PASSWORD, role: "ATTENDANT" });
      expect(byCashier.status).toBe(403);
      expect(byCashier.body.error.code).toBe("FORBIDDEN");

      const mgrMakesMgr = await createStaff(manager, { name: "Mo Two", email: "mo@kcp.rw", password: PASSWORD, role: "MANAGER" });
      expect(mgrMakesMgr.status).toBe(403);

      const mgrMakesAttendant = await createStaff(manager, { name: "Ada Attendant", phone: "0788000333", password: PASSWORD, role: "ATTENDANT" });
      expect(mgrMakesAttendant.status).toBe(201);
    });

    it("can't create privileged roles through the API, or duplicates, or without auth", async () => {
      const { tokens } = await registerOwner();
      const priv = await createStaff(tokens.accessToken, { name: "Evil", email: "e@x.rw", password: PASSWORD, role: "PARKING_OWNER" });
      expect(priv.status).toBe(400);
      const sup = await createStaff(tokens.accessToken, { name: "Evil", email: "e@x.rw", password: PASSWORD, role: "SUPER_ADMIN" });
      expect(sup.status).toBe(400);

      const dup = await createStaff(tokens.accessToken, { name: "Dup", email: "owner@kcp.rw", password: PASSWORD, role: "MANAGER" });
      expect(dup.status).toBe(409);

      expect((await request(app).post(`${API}/staff`).send({})).status).toBe(401);
    });

    it("keeps staff of different organizations separate", async () => {
      const a = await registerOwner();
      const b = await registerOwner({ organizationName: "Other Co", email: "b@other.rw", phone: "0788777666" });
      expect(a.user.organizationId).not.toBe(b.user.organizationId);

      const res = await createStaff(b.tokens.accessToken, { name: "Bea Cashier", phone: "0788555444", password: PASSWORD, role: "CASHIER" });
      expect(res.body.data.user.organizationId).toBe(b.user.organizationId);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("misc http behaviour", () => {
    it("returns 400 (not 500) for malformed JSON", async () => {
      const res = await request(app).post(`${API}/login`).set("Content-Type", "application/json").send("{bad json");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    });

    it("returns a JSON 404 for unknown routes", async () => {
      const res = await request(app).get("/api/v1/nope");
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("exposes the OpenAPI docs", async () => {
      const res = await request(app).get("/api/documentation/");
      expect(res.status).toBe(200);
    });
  });
});
