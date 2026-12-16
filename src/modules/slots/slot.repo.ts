import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index.js";
import {
  parkingSlots,
  type ParkingSlot,
  type NewParkingSlot,
  type SlotStatus,
  type SlotVehicleType,
} from "@/db/schemas/slot.schema.js";
import { parkingLots } from "@/db/schemas/lot.schema.js";
import { parkingSessions } from "@/db/schemas/parking-session.schema.js";
import type { Tx } from "@/types/db.t.js";
import type {
  SlotSummaryCounts,
  SlotWithLot,
} from "./slot.types.js";

/**
 * REPO: Handles raw Data Access for Parking Slots.
 * Every method optionally accepts a transaction handle (tx).
 */

export const listByLot = async (
  lotId: string,
  filters?: {
    status?: SlotStatus;
    vehicleType?: SlotVehicleType;
  },
  tx?: Tx
): Promise<ParkingSlot[]> => {
  const dbInstance = tx || db;

  const conditions = [eq(parkingSlots.lotId, lotId)];

  if (filters?.status) {
    conditions.push(eq(parkingSlots.status, filters.status));
  }
  if (filters?.vehicleType) {
    conditions.push(eq(parkingSlots.vehicleType, filters.vehicleType));
  }

  return await dbInstance
    .select()
    .from(parkingSlots)
    .where(and(...conditions))
    .orderBy(parkingSlots.slotNumber);
};

export const getLotSlotCounts = async (
  lotId: string,
  tx?: Tx
): Promise<SlotSummaryCounts> => {
  const dbInstance = tx || db;

  const [counts] = await dbInstance
    .select({
      total: sql<number>`count(${parkingSlots.id})::int`,
      available: sql<number>`count(case when ${parkingSlots.status} = 'AVAILABLE' then 1 end)::int`,
      occupied: sql<number>`count(case when ${parkingSlots.status} = 'OCCUPIED' then 1 end)::int`,
      outOfService: sql<number>`count(case when ${parkingSlots.status} = 'OUT_OF_SERVICE' then 1 end)::int`,
    })
    .from(parkingSlots)
    .where(eq(parkingSlots.lotId, lotId));

  return counts ?? { total: 0, available: 0, occupied: 0, outOfService: 0 };
};

/**
 * Finds a slot by ID while strictly enforcing organization tenant boundary
 * via an INNER JOIN on parking_lots.
 */
export const findById = async (
  slotId: string,
  organizationId: string,
  tx?: Tx
): Promise<SlotWithLot | null> => {
  const dbInstance = tx || db;

  const [row] = await dbInstance
    .select({
      slot: parkingSlots,
      lot: parkingLots,
    })
    .from(parkingSlots)
    .innerJoin(parkingLots, eq(parkingSlots.lotId, parkingLots.id))
    .where(
      and(
        eq(parkingSlots.id, slotId),
        eq(parkingLots.organizationId, organizationId)
      )
    )
    .limit(1);

  if (!row) return null;

  return {
    ...row.slot,
    lot: row.lot,
  };
};

export const findBySlotNumber = async (
  lotId: string,
  slotNumber: string,
  tx?: Tx
): Promise<ParkingSlot | null> => {
  const dbInstance = tx || db;

  const [slot] = await dbInstance
    .select()
    .from(parkingSlots)
    .where(
      and(
        eq(parkingSlots.lotId, lotId),
        eq(parkingSlots.slotNumber, slotNumber)
      )
    )
    .limit(1);

  return slot || null;
};

export const findExistingSlotNumbers = async (
  lotId: string,
  slotNumbers: string[],
  tx?: Tx
): Promise<string[]> => {
  if (slotNumbers.length === 0) return [];
  const dbInstance = tx || db;

  const rows = await dbInstance
    .select({ slotNumber: parkingSlots.slotNumber })
    .from(parkingSlots)
    .where(
      and(
        eq(parkingSlots.lotId, lotId),
        inArray(parkingSlots.slotNumber, slotNumbers)
      )
    );

  return rows.map((r) => r.slotNumber);
};

export const insertMany = async (
  slots: NewParkingSlot[],
  tx?: Tx
): Promise<ParkingSlot[]> => {
  if (slots.length === 0) return [];
  const dbInstance = tx || db;

  return await dbInstance
    .insert(parkingSlots)
    .values(slots)
    .returning();
};

export const update = async (
  slotId: string,
  data: Partial<NewParkingSlot>,
  tx?: Tx
): Promise<ParkingSlot | null> => {
  const dbInstance = tx || db;

  const [updated] = await dbInstance
    .update(parkingSlots)
    .set({
      ...data,
      version: sql`${parkingSlots.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(parkingSlots.id, slotId))
    .returning();

  return updated || null;
};

export const deleteById = async (
  slotId: string,
  tx?: Tx
): Promise<ParkingSlot | null> => {
  const dbInstance = tx || db;

  const [deleted] = await dbInstance
    .delete(parkingSlots)
    .where(eq(parkingSlots.id, slotId))
    .returning();

  return deleted || null;
};

/**
 * Reusable function for the parking session engine.
 * Locks the slot row using SELECT ... FOR UPDATE to avoid race conditions.
 */
export const lockSlotForAllocation = async (
  tx: Tx,
  slotId: string
): Promise<ParkingSlot | null> => {
  const [slot] = await tx
    .select()
    .from(parkingSlots)
    .where(eq(parkingSlots.id, slotId))
    .for("update");

  return slot || null;
};

/**
 * True when the slot has ever been used by a parking session (any status).
 * Replaces the placeholder hasSlotSessionHistory() in slot.utils.ts.
 */
export const hasSessionHistory = async (
  slotId: string,
  tx?: Tx
): Promise<boolean> => {
  const dbInstance = tx || db;
  const [row] = await dbInstance
    .select({ id: parkingSessions.id })
    .from(parkingSessions)
    .where(eq(parkingSessions.slotId, slotId))
    .limit(1);
  return Boolean(row);
};
