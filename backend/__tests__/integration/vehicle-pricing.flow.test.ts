import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import app from "@/app.js";
import { db, pool } from "@/db/index.js";
import {
  auditLogs,
  pricingRules,
  userLotAssignments,
  vehicles,
} from "@/db/schemas/index.js";

const describeDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const AUTH_API = "/api/v1/auth";
const LOTS_API = "/api/v1/lots";
const VEHICLES_API = "/api/v1/vehicles";
const PASSWORD = "Parking2026";

type Tokens = { accessToken: string; refreshToken: string };
type UserInfo = { id: string };

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

const registerOwner = async (prefix: string) => {
  const res = await request(app)
    .post(`${AUTH_API}/register`)
    .send({
      organizationName: `${prefix} Organization`,
      name: `${prefix} Owner`,
      email: `${prefix.toLowerCase()}-owner@example.rw`,
      phone: `+250788${Math.floor(100000 + Math.random() * 900000)}`,
      password: PASSWORD,
    });
  expect(res.status).toBe(201);
  return {
    user: res.body.data.user as UserInfo,
    tokens: res.body.data.tokens as Tokens,
  };
};

const createStaff = async (
  ownerToken: string,
  prefix: string,
  role: "MANAGER" | "ATTENDANT"
) => {
  const phone = `+250788${Math.floor(100000 + Math.random() * 900000)}`;
  const created = await request(app)
    .post(`${AUTH_API}/staff`)
    .set(bearer(ownerToken))
    .send({ name: prefix, phone, password: PASSWORD, role });
  expect(created.status).toBe(201);
  const login = await request(app)
    .post(`${AUTH_API}/login`)
    .send({ identifier: phone, password: PASSWORD });
  expect(login.status).toBe(200);
  return {
    user: created.body.data.user as UserInfo,
    tokens: login.body.data.tokens as Tokens,
  };
};

const createLot = async (token: string, name: string): Promise<string> => {
  const response = await request(app)
    .post(LOTS_API)
    .set(bearer(token))
    .send({ name });
  expect(response.status).toBe(201);
  return response.body.data.lot.id as string;
};

const createPricingRule = async (
  token: string,
  lotId: string,
  vehicleType: "CAR" | "ANY",
  effectiveFrom: Date,
  firstBlockPrice: number
) =>
  request(app)
    .post(`${LOTS_API}/${lotId}/pricing-rules`)
    .set(bearer(token))
    .send({
      vehicleType,
      gracePeriodMinutes: 0,
      firstBlockMinutes: 60,
      firstBlockPrice,
      additionalBlockMinutes: 60,
      additionalBlockPrice: 500,
      dailyMaxPrice: 5000,
      effectiveFrom: effectiveFrom.toISOString(),
    });

describeDb("vehicles and pricing rules flow (PostgreSQL)", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE pricing_rule_usage, audit_logs, pricing_rules, vehicles, parking_slots, user_lot_assignments, parking_lots, password_reset_tokens, refresh_tokens, users, organizations RESTART IDENTITY CASCADE`
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it("supports concurrency, tenant and lot scope, role gates, immutable pricing, and audits", async () => {
    const ownerA = await registerOwner("VehicleA");
    const ownerB = await registerOwner("VehicleB");
    const manager = await createStaff(ownerA.tokens.accessToken, "Manager A", "MANAGER");
    const attendant = await createStaff(ownerA.tokens.accessToken, "Attendant A", "ATTENDANT");
    const lotA = await createLot(ownerA.tokens.accessToken, "Lot A");
    const lotA2 = await createLot(ownerA.tokens.accessToken, "Lot A2");
    await createLot(ownerB.tokens.accessToken, "Lot B");
    await db.insert(userLotAssignments).values({ userId: attendant.user.id, lotId: lotA });

    const concurrentCreates = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(VEHICLES_API)
          .set(bearer(attendant.tokens.accessToken))
          .send({
            plateNumber: "rad 123 a",
            vehicleType: "CAR",
            ownerPhone: "0781234567",
          })
      )
    );
    expect(concurrentCreates.every((result) => [200, 201].includes(result.status))).toBe(true);
    const vehicleId = concurrentCreates[0]?.body.data.vehicle.id as string;
    expect(concurrentCreates.every((result) => result.body.data.vehicle.id === vehicleId)).toBe(true);
    const [vehicleCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(vehicles);
    expect(vehicleCount?.count).toBe(1);

    const plateSearch = await request(app)
      .get(`${VEHICLES_API}?plate=RAD12&page=1&pageSize=10`)
      .set(bearer(manager.tokens.accessToken));
    expect(plateSearch.status).toBe(200);
    expect(plateSearch.body.data).toHaveLength(1);
    const phoneSearch = await request(app)
      .get(`${VEHICLES_API}?phone=%2B250781234567`)
      .set(bearer(manager.tokens.accessToken));
    expect(phoneSearch.body.data).toHaveLength(1);

    const otherTenantRead = await request(app)
      .get(`${VEHICLES_API}/${vehicleId}`)
      .set(bearer(ownerB.tokens.accessToken));
    expect(otherTenantRead.status).toBe(404);
    const otherTenantList = await request(app)
      .get(VEHICLES_API)
      .set(bearer(ownerB.tokens.accessToken));
    expect(otherTenantList.body.data).toHaveLength(0);

    const attendantPatch = await request(app)
      .patch(`${VEHICLES_API}/${vehicleId}`)
      .set(bearer(attendant.tokens.accessToken))
      .send({ ownerName: "Not Allowed" });
    expect(attendantPatch.status).toBe(403);
    const managerPatch = await request(app)
      .patch(`${VEHICLES_API}/${vehicleId}`)
      .set(bearer(manager.tokens.accessToken))
      .send({ ownerName: "Updated Owner" });
    expect(managerPatch.status).toBe(200);

    const baseTime = Date.now();
    const oldStart = new Date(baseTime - 7 * 24 * 60 * 60 * 1000);
    const anyRule = await createPricingRule(
      ownerA.tokens.accessToken,
      lotA,
      "ANY",
      oldStart,
      900
    );
    expect(anyRule.status).toBe(201);
    const otherTenantPricingRead = await request(app)
      .get(`${LOTS_API}/${lotA}/pricing-rules`)
      .set(bearer(ownerB.tokens.accessToken));
    expect(otherTenantPricingRead.status).toBe(404);
    const carRule = await createPricingRule(
      ownerA.tokens.accessToken,
      lotA,
      "CAR",
      oldStart,
      1000
    );
    expect(carRule.status).toBe(201);
    const oldRuleId = carRule.body.data.rule.id as string;

    const managerCreate = await createPricingRule(
      manager.tokens.accessToken,
      lotA,
      "CAR",
      new Date(baseTime),
      1100
    );
    expect(managerCreate.status).toBe(403);
    const attendantCurrent = await request(app)
      .get(`${LOTS_API}/${lotA}/pricing-rules/current?vehicleType=CAR`)
      .set(bearer(attendant.tokens.accessToken));
    expect(attendantCurrent.status).toBe(200);
    expect(attendantCurrent.body.data.rule.id).toBe(oldRuleId);
    const outOfScopeCurrent = await request(app)
      .get(`${LOTS_API}/${lotA2}/pricing-rules/current?vehicleType=CAR`)
      .set(bearer(attendant.tokens.accessToken));
    expect(outOfScopeCurrent.status).toBe(404);

    const overlap = await createPricingRule(
      ownerA.tokens.accessToken,
      lotA,
      "CAR",
      new Date(baseTime - 1000),
      1500
    );
    expect(overlap.status).toBe(409);

    const pastEntry = new Date(baseTime - 5 * 24 * 60 * 60 * 1000);
    const previewBefore = await request(app)
      .post(`${LOTS_API}/${lotA}/pricing-rules/preview`)
      .set(bearer(manager.tokens.accessToken))
      .send({
        vehicleType: "CAR",
        entryTime: pastEntry.toISOString(),
        exitTime: new Date(pastEntry.getTime() + 60 * 60 * 1000).toISOString(),
      });
    expect(previewBefore.body.data.fee.amount).toBe(1000);

    const replacementStart = new Date(baseTime - 2 * 24 * 60 * 60 * 1000);
    const replacement = await request(app)
      .post(`/api/v1/pricing-rules/${oldRuleId}/replace`)
      .set(bearer(ownerA.tokens.accessToken))
      .send({
        vehicleType: "CAR",
        gracePeriodMinutes: 0,
        firstBlockMinutes: 60,
        firstBlockPrice: 2200,
        additionalBlockMinutes: 60,
        additionalBlockPrice: 800,
        dailyMaxPrice: 6000,
        effectiveFrom: replacementStart.toISOString(),
      });
    expect(replacement.status).toBe(201);
    const [oldRule] = await db
      .select()
      .from(pricingRules)
      .where(eq(pricingRules.id, oldRuleId));
    expect(oldRule?.effectiveTo?.toISOString()).toBe(replacementStart.toISOString());
    expect(oldRule?.version).toBe(1);

    const previewAfter = await request(app)
      .post(`${LOTS_API}/${lotA}/pricing-rules/preview`)
      .set(bearer(manager.tokens.accessToken))
      .send({
        vehicleType: "CAR",
        entryTime: pastEntry.toISOString(),
        exitTime: new Date(pastEntry.getTime() + 60 * 60 * 1000).toISOString(),
      });
    expect(previewAfter.body.data.fee.amount).toBe(previewBefore.body.data.fee.amount);

    const specificAfterReplacement = await request(app)
      .get(`${LOTS_API}/${lotA}/pricing-rules/current?vehicleType=CAR`)
      .set(bearer(manager.tokens.accessToken));
    expect(specificAfterReplacement.body.data.rule.vehicleType).toBe("CAR");
    expect(specificAfterReplacement.body.data.rule.firstBlockPrice).toBe(2200);

    const audits = await db
      .select({ action: auditLogs.action })
      .from(auditLogs);
    expect(audits.some((row) => row.action === "VEHICLE_CREATED")).toBe(true);
    expect(audits.some((row) => row.action === "VEHICLE_UPDATED")).toBe(true);
    expect(audits.some((row) => row.action === "PRICING_RULE_CREATED")).toBe(true);
    expect(audits.some((row) => row.action === "PRICING_RULE_CHANGED")).toBe(true);
  });
});
