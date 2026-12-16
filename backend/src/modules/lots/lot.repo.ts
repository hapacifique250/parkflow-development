import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "@/db/index.js";
import {
  parkingLots,
  userLotAssignments,
  type ParkingLot,
  type NewParkingLot,
} from "@/db/schemas/lot.schema.js";
import { parkingSlots } from "@/db/schemas/slot.schema.js";
import type { Tx } from "@/types/db.t.js";
import type { LotWithCounts } from "./lot.types.js";
import type { AuthUser } from "@/types/auth.t.js";

export interface LotAccessOptions {
  allowUnassignedAttendantLots?: boolean;
}

export const findById = async (
  lotId: string,
  organizationId: string,
  tx?: Tx
): Promise<ParkingLot | null> => {
  const dbInstance = tx || db;
  const [lot] = await dbInstance
    .select()
    .from(parkingLots)
    .where(
      and(
        eq(parkingLots.id, lotId),
        eq(parkingLots.organizationId, organizationId)
      )
    )
    .limit(1);

  return lot || null;
};

export const findByName = async (
  organizationId: string,
  name: string,
  tx?: Tx
): Promise<ParkingLot | null> => {
  const dbInstance = tx || db;
  const [lot] = await dbInstance
    .select()
    .from(parkingLots)
    .where(
      and(
        eq(parkingLots.organizationId, organizationId),
        eq(parkingLots.name, name)
      )
    )
    .limit(1);

  return lot || null;
};

export const getUserAssignedLotIds = async (
  userId: string,
  tx?: Tx
): Promise<string[]> => {
  const dbInstance = tx || db;
  const assignments = await dbInstance
    .select({ lotId: userLotAssignments.lotId })
    .from(userLotAssignments)
    .where(eq(userLotAssignments.userId, userId));

  return assignments.map((a) => a.lotId);
};

export const listWithCounts = async (
  user: AuthUser,
  assignedLotIds?: string[],
  tx?: Tx
): Promise<LotWithCounts[]> => {
  const dbInstance = tx || db;

  let accessCondition;
  if (user.role === "SUPER_ADMIN") {
    accessCondition = undefined;
  } else if (!assignedLotIds) {
    accessCondition = eq(parkingLots.organizationId, user.organizationId!);
  } else {
    accessCondition = and(
      eq(parkingLots.organizationId, user.organizationId!),
      inArray(parkingLots.id, assignedLotIds)
    );
  }

  const query = dbInstance
    .select({
      id: parkingLots.id,
      organizationId: parkingLots.organizationId,
      name: parkingLots.name,
      address: parkingLots.address,
      status: parkingLots.status,
      createdAt: parkingLots.createdAt,
      updatedAt: parkingLots.updatedAt,
      totalSlots: sql<number>`count(${parkingSlots.id})::int`,
      availableSlots: sql<number>`count(case when ${parkingSlots.status} = 'AVAILABLE' then 1 end)::int`,
      occupiedSlots: sql<number>`count(case when ${parkingSlots.status} = 'OCCUPIED' then 1 end)::int`,
      outOfServiceSlots: sql<number>`count(case when ${parkingSlots.status} = 'OUT_OF_SERVICE' then 1 end)::int`,
    })
    .from(parkingLots)
    .leftJoin(parkingSlots, eq(parkingSlots.lotId, parkingLots.id));

  const rows = accessCondition
    ? await query
        .where(accessCondition)
        .groupBy(parkingLots.id)
        .orderBy(parkingLots.name)
    : await query
        .groupBy(parkingLots.id)
        .orderBy(parkingLots.name);

  return rows.map((r) => ({
    id: r.id,
    organizationId: r.organizationId,
    name: r.name,
    address: r.address,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    slotCounts: {
      total: r.totalSlots,
      available: r.availableSlots,
      occupied: r.occupiedSlots,
      outOfService: r.outOfServiceSlots,
    },
  }));
};

export const findByIdWithCounts = async (
  lotId: string,
  organizationId: string,
  tx?: Tx
): Promise<LotWithCounts | null> => {
  const dbInstance = tx || db;
  const [row] = await dbInstance
    .select({
      id: parkingLots.id,
      organizationId: parkingLots.organizationId,
      name: parkingLots.name,
      address: parkingLots.address,
      status: parkingLots.status,
      createdAt: parkingLots.createdAt,
      updatedAt: parkingLots.updatedAt,
      totalSlots: sql<number>`count(${parkingSlots.id})::int`,
      availableSlots: sql<number>`count(case when ${parkingSlots.status} = 'AVAILABLE' then 1 end)::int`,
      occupiedSlots: sql<number>`count(case when ${parkingSlots.status} = 'OCCUPIED' then 1 end)::int`,
      outOfServiceSlots: sql<number>`count(case when ${parkingSlots.status} = 'OUT_OF_SERVICE' then 1 end)::int`,
    })
    .from(parkingLots)
    .leftJoin(parkingSlots, eq(parkingSlots.lotId, parkingLots.id))
    .where(
      and(
        eq(parkingLots.id, lotId),
        eq(parkingLots.organizationId, organizationId)
      )
    )
    .groupBy(parkingLots.id)
    .limit(1);

  if (!row) return null;

  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    address: row.address,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    slotCounts: {
      total: row.totalSlots,
      available: row.availableSlots,
      occupied: row.occupiedSlots,
      outOfService: row.outOfServiceSlots,
    },
  };
};

export const create = async (
  data: NewParkingLot,
  tx?: Tx
): Promise<ParkingLot> => {
  const dbInstance = tx || db;
  const [created] = await dbInstance
    .insert(parkingLots)
    .values(data)
    .returning();

  return created;
};

export const update = async (
  lotId: string,
  organizationId: string,
  data: Partial<NewParkingLot>,
  tx?: Tx
): Promise<ParkingLot | null> => {
  const dbInstance = tx || db;
  const [updated] = await dbInstance
    .update(parkingLots)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(parkingLots.id, lotId),
        eq(parkingLots.organizationId, organizationId)
      )
    )
    .returning();

  return updated || null;
};

export const hasOccupiedSlots = async (
  lotId: string,
  tx?: Tx
): Promise<boolean> => {
  const dbInstance = tx || db;
  const [res] = await dbInstance
    .select({ count: sql<number>`count(*)::int` })
    .from(parkingSlots)
    .where(
      and(
        eq(parkingSlots.lotId, lotId),
        eq(parkingSlots.status, "OCCUPIED")
      )
    );

  return (res?.count ?? 0) > 0;
};

export const isLotAccessible = async (
  user: AuthUser,
  lotId: string,
  tx?: Tx,
  options: LotAccessOptions = {}
): Promise<boolean> => {
  if (!user.organizationId && user.role !== "SUPER_ADMIN") return false;

  const lot = await findById(lotId, user.organizationId!, tx);
  if (!lot) return false;

  if (user.role === "PARKING_OWNER" || user.role === "SUPER_ADMIN") {
    return true;
  }

  if (user.role === "ATTENDANT" && options.allowUnassignedAttendantLots) {
    return true;
  }

  const assignedLotIds = await getUserAssignedLotIds(user.id, tx);

  if (user.role === "MANAGER") {
    // If manager has specific lot assignments, they must match
    if (assignedLotIds.length > 0) {
      return assignedLotIds.includes(lotId);
    }
    // Otherwise manager can access all lots in their organization
    return true;
  }

  // ATTENDANT or CASHIER must be in assigned lots
  return assignedLotIds.includes(lotId);
};
