/**
 * End-to-end integration tests for LOTS AND SLOTS module.
 *
 * Runs against a real PostgreSQL database when TEST_DATABASE_URL is set:
 *   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/parkflow_test npm test
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "@jest/globals";
import request from "supertest";
import { sql, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import app from "@/app.js";
import { db, pool } from "@/db/index.js";
import {
  parkingSlots,
  userLotAssignments,
  auditLogs,
} from "@/db/schemas/index.js";

const describeDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

const AUTH_API = "/api/v1/auth";
const LOTS_API = "/api/v1/lots";
const SLOTS_API = "/api/v1/slots";
const PASSWORD = "Parking2026";

type Tokens = { accessToken: string; refreshToken: string };

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

const registerOrgAndOwner = async (prefix: string) => {
  const res = await request(app)
    .post(`${AUTH_API}/register`)
    .send({
      organizationName: `${prefix} Org`,
      name: `${prefix} Owner`,
      email: `${prefix.toLowerCase()}owner@example.rw`,
      phone: `+250788${Math.floor(100000 + Math.random() * 900000)}`,
      password: PASSWORD,
    });
  expect(res.status).toBe(201);
  return {
    user: res.body.data.user,
    tokens: res.body.data.tokens as Tokens,
  };
};

const createStaffUser = async (
  ownerToken: string,
  staff: { name: string; phone: string; role: "MANAGER" | "ATTENDANT" | "CASHIER" }
) => {
  const res = await request(app)
    .post(`${AUTH_API}/staff`)
    .set(bearer(ownerToken))
    .send({
      name: staff.name,
      phone: staff.phone,
      password: PASSWORD,
      role: staff.role,
    });
  expect(res.status).toBe(201);

  // Login as staff to get token
  const loginRes = await request(app)
    .post(`${AUTH_API}/login`)
    .send({ identifier: staff.phone, password: PASSWORD });
  expect(loginRes.status).toBe(200);

  return {
    user: res.body.data.user,
    tokens: loginRes.body.data.tokens as Tokens,
  };
};

describeDb("lots and slots flow (PostgreSQL)", () => {
  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE audit_logs, parking_slots, user_lot_assignments, parking_lots, password_reset_tokens, refresh_tokens, users, organizations RESTART IDENTITY CASCADE`
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("Role matrix per endpoint", () => {
    it("enforces permissions across all roles for lots and slots", async () => {
      const owner = await registerOrgAndOwner("Alpha");
      const manager = await createStaffUser(owner.tokens.accessToken, {
        name: "Marc Manager",
        phone: "+250788111001",
        role: "MANAGER",
      });
      const attendant = await createStaffUser(owner.tokens.accessToken, {
        name: "Alex Attendant",
        phone: "+250788111002",
        role: "ATTENDANT",
      });
      const cashier = await createStaffUser(owner.tokens.accessToken, {
        name: "Claire Cashier",
        phone: "+250788111003",
        role: "CASHIER",
      });

      // 1. POST /lots (Only PARKING_OWNER)
      const nonOwnerPost = await request(app)
        .post(LOTS_API)
        .set(bearer(manager.tokens.accessToken))
        .send({ name: "Manager Lot" });
      expect(nonOwnerPost.status).toBe(403);

      const ownerCreate = await request(app)
        .post(LOTS_API)
        .set(bearer(owner.tokens.accessToken))
        .send({ name: "Lot Alpha 1", address: "Kigali CBD" });
      expect(ownerCreate.status).toBe(201);
      const lotId = ownerCreate.body.data.lot.id;

      // Assign attendant and cashier to lotId
      await db.insert(userLotAssignments).values([
        { userId: attendant.user.id, lotId },
        { userId: cashier.user.id, lotId },
      ]);

      // 2. GET /lots (All roles scoped)
      for (const t of [
        owner.tokens.accessToken,
        manager.tokens.accessToken,
        attendant.tokens.accessToken,
        cashier.tokens.accessToken,
      ]) {
        const getRes = await request(app).get(LOTS_API).set(bearer(t));
        expect(getRes.status).toBe(200);
        expect(getRes.body.data.lots).toHaveLength(1);
      }

      // 3. PATCH /lots/:lotId (Only PARKING_OWNER)
      const mgrPatch = await request(app)
        .patch(`${LOTS_API}/${lotId}`)
        .set(bearer(manager.tokens.accessToken))
        .send({ name: "Renamed" });
      expect(mgrPatch.status).toBe(403);

      const ownerPatch = await request(app)
        .patch(`${LOTS_API}/${lotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ name: "Alpha Central Lot" });
      expect(ownerPatch.status).toBe(200);

      // 4. POST /lots/:lotId/slots (PARKING_OWNER, MANAGER)
      const attendantCreateSlot = await request(app)
        .post(`${LOTS_API}/${lotId}/slots`)
        .set(bearer(attendant.tokens.accessToken))
        .send({ slotNumber: "A-01" });
      expect(attendantCreateSlot.status).toBe(403);

      const mgrCreateSlot = await request(app)
        .post(`${LOTS_API}/${lotId}/slots`)
        .set(bearer(manager.tokens.accessToken))
        .send({ slotNumber: "A-01", vehicleType: "CAR" });
      expect(mgrCreateSlot.status).toBe(201);
      const slotId = mgrCreateSlot.body.data.slot.id;

      // 5. POST /lots/:lotId/slots/bulk (PARKING_OWNER, MANAGER)
      const cashierBulk = await request(app)
        .post(`${LOTS_API}/${lotId}/slots/bulk`)
        .set(bearer(cashier.tokens.accessToken))
        .send({ prefix: "B-", start: 1, count: 5 });
      expect(cashierBulk.status).toBe(403);

      const ownerBulk = await request(app)
        .post(`${LOTS_API}/${lotId}/slots/bulk`)
        .set(bearer(owner.tokens.accessToken))
        .send({ prefix: "B-", start: 1, count: 5, padLength: 2 });
      expect(ownerBulk.status).toBe(201);
      expect(ownerBulk.body.data.count).toBe(5);

      // 6. GET /lots/:lotId/slots (all assigned staff and owner)
      const listSlots = await request(app)
        .get(`${LOTS_API}/${lotId}/slots`)
        .set(bearer(attendant.tokens.accessToken));
      expect(listSlots.status).toBe(200);
      expect(listSlots.body.data.summary.total).toBe(6);
      expect(listSlots.body.data.slots).toHaveLength(6);

      // 7. PATCH /slots/:slotId (PARKING_OWNER, MANAGER)
      const attendantEdit = await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(attendant.tokens.accessToken))
        .send({ status: "OUT_OF_SERVICE" });
      expect(attendantEdit.status).toBe(403);

      const mgrEdit = await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(manager.tokens.accessToken))
        .send({ status: "OUT_OF_SERVICE" });
      expect(mgrEdit.status).toBe(200);

      // 8. DELETE /slots/:slotId (Only PARKING_OWNER)
      const mgrDelete = await request(app)
        .delete(`${SLOTS_API}/${slotId}`)
        .set(bearer(manager.tokens.accessToken));
      expect(mgrDelete.status).toBe(403);

      const ownerDelete = await request(app)
        .delete(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken));
      expect(ownerDelete.status).toBe(200);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("Tenant isolation & unassigned lot access (404 guard)", () => {
    it("ensures Org A cannot read or modify Org B lots or slots, returning 404", async () => {
      const orgA = await registerOrgAndOwner("OrgA");
      const orgB = await registerOrgAndOwner("OrgB");

      const lotBRes = await request(app)
        .post(LOTS_API)
        .set(bearer(orgB.tokens.accessToken))
        .send({ name: "Org B Private Lot" });
      const lotBId = lotBRes.body.data.lot.id;

      const slotBRes = await request(app)
        .post(`${LOTS_API}/${lotBId}/slots`)
        .set(bearer(orgB.tokens.accessToken))
        .send({ slotNumber: "B-100" });
      const slotBId = slotBRes.body.data.slot.id;

      // Org A attempts access to Org B lot
      const aGetLot = await request(app)
        .get(`${LOTS_API}/${lotBId}/slots`)
        .set(bearer(orgA.tokens.accessToken));
      expect(aGetLot.status).toBe(404);
      expect(aGetLot.body.error.code).toBe("LOT_NOT_FOUND");

      const aPatchLot = await request(app)
        .patch(`${LOTS_API}/${lotBId}`)
        .set(bearer(orgA.tokens.accessToken))
        .send({ name: "Hijacked" });
      expect(aPatchLot.status).toBe(404);

      const aCreateSlot = await request(app)
        .post(`${LOTS_API}/${lotBId}/slots`)
        .set(bearer(orgA.tokens.accessToken))
        .send({ slotNumber: "X-01" });
      expect(aCreateSlot.status).toBe(404);

      // Org A attempts access to Org B slot
      const aPatchSlot = await request(app)
        .patch(`${SLOTS_API}/${slotBId}`)
        .set(bearer(orgA.tokens.accessToken))
        .send({ status: "OUT_OF_SERVICE" });
      expect(aPatchSlot.status).toBe(404);
      expect(aPatchSlot.body.error.code).toBe("SLOT_NOT_FOUND");

      const aDeleteSlot = await request(app)
        .delete(`${SLOTS_API}/${slotBId}`)
        .set(bearer(orgA.tokens.accessToken));
      expect(aDeleteSlot.status).toBe(404);
      expect(aDeleteSlot.body.error.code).toBe("SLOT_NOT_FOUND");
    });

    it("restricts an attendant assigned to lot 1 from accessing lot 2 with 404", async () => {
      const owner = await registerOrgAndOwner("Beta");

      const lot1 = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Lot 1" })
      ).body.data.lot;

      const lot2 = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Lot 2" })
      ).body.data.lot;

      const attendant = await createStaffUser(owner.tokens.accessToken, {
        name: "Attendant One",
        phone: "+250788222001",
        role: "ATTENDANT",
      });

      // Assign to lot 1 ONLY
      await db.insert(userLotAssignments).values({
        userId: attendant.user.id,
        lotId: lot1.id,
      });

      // Can access Lot 1
      const okRes = await request(app)
        .get(`${LOTS_API}/${lot1.id}/slots`)
        .set(bearer(attendant.tokens.accessToken));
      expect(okRes.status).toBe(200);

      // Cannot access Lot 2 -> 404
      const deniedRes = await request(app)
        .get(`${LOTS_API}/${lot2.id}/slots`)
        .set(bearer(attendant.tokens.accessToken));
      expect(deniedRes.status).toBe(404);
      expect(deniedRes.body.error.code).toBe("LOT_NOT_FOUND");

      // In GET /lots, only Lot 1 is visible to this attendant
      const lotsList = await request(app)
        .get(LOTS_API)
        .set(bearer(attendant.tokens.accessToken));
      expect(lotsList.status).toBe(200);
      expect(lotsList.body.data.lots).toHaveLength(1);
      expect(lotsList.body.data.lots[0].id).toBe(lot1.id);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("Slot number uniqueness & bulk atomicity", () => {
    it("rejects duplicate slot_number in the same lot (409) but allows it in another lot", async () => {
      const owner = await registerOrgAndOwner("Gamma");

      const lotA = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Lot A" })
      ).body.data.lot;

      const lotB = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Lot B" })
      ).body.data.lot;

      // Create "A-01" in Lot A
      const first = await request(app)
        .post(`${LOTS_API}/${lotA.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "A-01" });
      expect(first.status).toBe(201);

      // Duplicate in Lot A is rejected
      const dup = await request(app)
        .post(`${LOTS_API}/${lotA.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "A-01" });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe("SLOT_NUMBER_EXISTS");

      // Same slotNumber in Lot B succeeds
      const diffLot = await request(app)
        .post(`${LOTS_API}/${lotB.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "A-01" });
      expect(diffLot.status).toBe(201);
    });

    it("bulk create fails atomically if any slot already exists and inserts nothing", async () => {
      const owner = await registerOrgAndOwner("Delta");

      const lot = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Delta Bulk Lot" })
      ).body.data.lot;

      // Seed slot "C-03" first
      await request(app)
        .post(`${LOTS_API}/${lot.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "C-03" });

      // Attempt to bulk create C-01 to C-05 (which collides on C-03)
      const bulkRes = await request(app)
        .post(`${LOTS_API}/${lot.id}/slots/bulk`)
        .set(bearer(owner.tokens.accessToken))
        .send({
          prefix: "C-",
          start: 1,
          count: 5,
          padLength: 2,
        });

      expect(bulkRes.status).toBe(409);
      expect(bulkRes.body.error.code).toBe("SLOT_NUMBER_EXISTS");

      // Verify that NO other slots were inserted
      const slotsInDb = await db
        .select()
        .from(parkingSlots)
        .where(eq(parkingSlots.lotId, lot.id));
      expect(slotsInDb).toHaveLength(1);
      expect(slotsInDb[0].slotNumber).toBe("C-03");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("OCCUPIED slot invariants & lot deactivation guard", () => {
    it("prevents editing, setting out of service, or deleting an OCCUPIED slot", async () => {
      const owner = await registerOrgAndOwner("Epsilon");

      const lot = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Occupancy Test Lot" })
      ).body.data.lot;

      const slotRes = await request(app)
        .post(`${LOTS_API}/${lot.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "OCC-01" });
      const slotId = slotRes.body.data.slot.id;

      // Simulate a parking session taking the slot by direct DB update
      await db
        .update(parkingSlots)
        .set({ status: "OCCUPIED" })
        .where(eq(parkingSlots.id, slotId));

      // 1. Cannot update metadata of occupied slot
      const updateMeta = await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "OCC-99" });
      expect(updateMeta.status).toBe(400);
      expect(updateMeta.body.error.code).toBe("SLOT_OCCUPIED");

      // 2. Cannot change status of occupied slot to OUT_OF_SERVICE
      const updateStatus = await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ status: "OUT_OF_SERVICE" });
      expect(updateStatus.status).toBe(400);
      expect(updateStatus.body.error.code).toBe("SLOT_OCCUPIED");

      // 3. Cannot delete occupied slot
      const deleteSlot = await request(app)
        .delete(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken));
      expect(deleteSlot.status).toBe(400);
      expect(deleteSlot.body.error.code).toBe("SLOT_OCCUPIED");

      // 4. Cannot deactivate a lot while it has OCCUPIED slots
      const deactivateLot = await request(app)
        .patch(`${LOTS_API}/${lot.id}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ status: "INACTIVE" });
      expect(deactivateLot.status).toBe(400);
      expect(deactivateLot.body.error.code).toBe("SLOT_OCCUPIED");
    });

    it("rejects manual requests to set status to OCCUPIED", async () => {
      const owner = await registerOrgAndOwner("Zeta");

      const lot = (
        await request(app)
          .post(LOTS_API)
          .set(bearer(owner.tokens.accessToken))
          .send({ name: "Manual Status Test Lot" })
      ).body.data.lot;

      const slotRes = await request(app)
        .post(`${LOTS_API}/${lot.id}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "Z-01" });
      const slotId = slotRes.body.data.slot.id;

      const manualOccupied = await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ status: "OCCUPIED" });
      expect(manualOccupied.status).toBe(400);
      expect(manualOccupied.body.error.code).toBe("INVALID_SLOT_STATUS_CHANGE");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe("Audit trail logging", () => {
    it("writes an audit log entry in the same transaction for each mutation", async () => {
      const owner = await registerOrgAndOwner("Eta");

      // 1. LOT_CREATED
      const lotRes = await request(app)
        .post(LOTS_API)
        .set(bearer(owner.tokens.accessToken))
        .send({ name: "Audit Test Lot" });
      const lotId = lotRes.body.data.lot.id;

      // 2. LOT_UPDATED
      await request(app)
        .patch(`${LOTS_API}/${lotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ name: "Audit Test Lot Renamed" });

      // 3. SLOT_CREATED
      const slotRes = await request(app)
        .post(`${LOTS_API}/${lotId}/slots`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "AUD-01" });
      const slotId = slotRes.body.data.slot.id;

      // 4. SLOT_STATUS_CHANGED
      await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ status: "OUT_OF_SERVICE" });

      // 5. SLOT_UPDATED
      await request(app)
        .patch(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken))
        .send({ slotNumber: "AUD-01-RENAMED", vehicleType: "TRUCK" });

      // 6. SLOT_DELETED
      await request(app)
        .delete(`${SLOTS_API}/${slotId}`)
        .set(bearer(owner.tokens.accessToken));

      // Query audit_logs
      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.organizationId, owner.user.organizationId));

      const actions = logs.map((l) => l.action);
      expect(actions).toContain("LOT_CREATED");
      expect(actions).toContain("LOT_UPDATED");
      expect(actions).toContain("SLOT_CREATED");
      expect(actions).toContain("SLOT_STATUS_CHANGED");
      expect(actions).toContain("SLOT_UPDATED");
      expect(actions).toContain("SLOT_DELETED");

      for (const log of logs) {
        expect(log.actorUserId).toBe(owner.user.id);
        expect(log.organizationId).toBe(owner.user.organizationId);
      }
    });
  });
});
