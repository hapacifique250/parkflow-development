import {
  and,
  desc,
  eq,
  getTableColumns,
  gte,
  ilike,
  inArray,
  lte,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db/index.js";
import {
  parkingSessions,
  ticketCounters,
  TERMINAL_SESSION_STATUSES,
  type NewParkingSession,
  type ParkingSession,
  type SessionStatus,
} from "@/db/schemas/parking-session.schema.js";
import { parkingLots } from "@/db/schemas/lot.schema.js";
import { parkingSlots } from "@/db/schemas/slot.schema.js";
import { vehicles, type Vehicle, type VehicleType } from "@/db/schemas/vehicle.schema.js";
import { vehiclePhotos, type NewVehiclePhoto } from "@/db/schemas/vehicle-photo.schema.js";
import type { Tx } from "@/types/db.t.js";

/** Row shape returned by the joined "view" queries. */
const viewSelection = {
  session: getTableColumns(parkingSessions),
  vehicle: {
    id: vehicles.id,
    plateNumberNormalized: vehicles.plateNumberNormalized,
    displayPlate: vehicles.displayPlate,
    vehicleType: vehicles.vehicleType,
    ownerName: vehicles.ownerName,
    ownerPhone: vehicles.ownerPhone,
    createdAt: vehicles.createdAt,
  },
  slot: { id: parkingSlots.id, slotNumber: parkingSlots.slotNumber },
  lot: { id: parkingLots.id, name: parkingLots.name },
};

export type SessionRow = {
  session: ParkingSession;
  vehicle: {
    id: string;
    plateNumberNormalized: string;
    displayPlate: string;
    vehicleType: "CAR" | "MOTORCYCLE" | "TRUCK" | "OTHER";
    ownerName: string | null;
    ownerPhone: string | null;
    createdAt: Date;
  };
  slot: { id: string; slotNumber: string };
  lot: { id: string; name: string };
};

const OPEN_STATUSES_EXCLUDED: SessionStatus[] = [...TERMINAL_SESSION_STATUSES];

export interface SessionScope {
  organizationId: string;
  /** Restrict to these lots. Undefined means every lot of the organization. */
  lotIds?: string[];
}

export interface SessionFilters {
  /** Only sessions that still hold a slot (non-terminal). */
  openOnly?: boolean;
  status?: SessionStatus;
  ticket?: string;
  plate?: string;
  phone?: string;
  slotNumber?: string;
  from?: Date;
  to?: Date;
  offset: number;
  limit: number;
}

const buildConditions = (scope: SessionScope, filters: SessionFilters): SQL[] => {
  const conditions: SQL[] = [eq(parkingSessions.organizationId, scope.organizationId)];
  if (scope.lotIds) conditions.push(inArray(parkingSessions.lotId, scope.lotIds));
  if (filters.openOnly) {
    conditions.push(notInArray(parkingSessions.status, OPEN_STATUSES_EXCLUDED));
  }
  if (filters.status) conditions.push(eq(parkingSessions.status, filters.status));
  if (filters.ticket) conditions.push(eq(parkingSessions.ticketNumber, filters.ticket));
  // Plates are normalized to [A-Z0-9] before reaching the repo, so no LIKE wildcards can sneak in.
  if (filters.plate) {
    conditions.push(ilike(vehicles.plateNumberNormalized, `%${filters.plate}%`));
  }
  if (filters.phone) conditions.push(eq(vehicles.ownerPhone, filters.phone));
  if (filters.slotNumber) conditions.push(eq(parkingSlots.slotNumber, filters.slotNumber));
  if (filters.from) conditions.push(gte(parkingSessions.entryTime, filters.from));
  if (filters.to) conditions.push(lte(parkingSessions.entryTime, filters.to));
  return conditions;
};

export const search = async (
  scope: SessionScope,
  filters: SessionFilters,
  tx?: Tx
): Promise<{ rows: SessionRow[]; total: number }> => {
  const dbInstance = tx || db;
  const where = and(...buildConditions(scope, filters));

  const [count] = await dbInstance
    .select({ total: sql<number>`count(*)::int` })
    .from(parkingSessions)
    .innerJoin(vehicles, eq(vehicles.id, parkingSessions.vehicleId))
    .innerJoin(parkingSlots, eq(parkingSlots.id, parkingSessions.slotId))
    .where(where);

  const rows = await dbInstance
    .select(viewSelection)
    .from(parkingSessions)
    .innerJoin(vehicles, eq(vehicles.id, parkingSessions.vehicleId))
    .innerJoin(parkingSlots, eq(parkingSlots.id, parkingSessions.slotId))
    .innerJoin(parkingLots, eq(parkingLots.id, parkingSessions.lotId))
    .where(where)
    .orderBy(desc(parkingSessions.entryTime), desc(parkingSessions.id))
    .limit(filters.limit)
    .offset(filters.offset);

  return { rows, total: count?.total ?? 0 };
};

export const findViewById = async (
  sessionId: string,
  organizationId: string,
  tx?: Tx
): Promise<SessionRow | null> => {
  const dbInstance = tx || db;
  const [row] = await dbInstance
    .select(viewSelection)
    .from(parkingSessions)
    .innerJoin(vehicles, eq(vehicles.id, parkingSessions.vehicleId))
    .innerJoin(parkingSlots, eq(parkingSlots.id, parkingSessions.slotId))
    .innerJoin(parkingLots, eq(parkingLots.id, parkingSessions.lotId))
    .where(
      and(
        eq(parkingSessions.id, sessionId),
        eq(parkingSessions.organizationId, organizationId)
      )
    )
    .limit(1);
  return row ?? null;
};

/** Locks the session row (SELECT ... FOR UPDATE), scoped to the organization. */
export const findByIdForUpdate = async (
  sessionId: string,
  organizationId: string,
  tx: Tx
): Promise<ParkingSession | null> => {
  const [session] = await tx
    .select()
    .from(parkingSessions)
    .where(
      and(
        eq(parkingSessions.id, sessionId),
        eq(parkingSessions.organizationId, organizationId)
      )
    )
    .for("update");
  return session ?? null;
};

export const findByIdempotencyKey = async (
  organizationId: string,
  key: string,
  tx?: Tx
): Promise<ParkingSession | null> => {
  const dbInstance = tx || db;
  const [session] = await dbInstance
    .select()
    .from(parkingSessions)
    .where(
      and(
        eq(parkingSessions.organizationId, organizationId),
        eq(parkingSessions.idempotencyKey, key)
      )
    )
    .limit(1);
  return session ?? null;
};

export const insertPhoto = async (data: NewVehiclePhoto, tx: Tx) => {
  const [photo] = await tx.insert(vehiclePhotos).values(data).returning();
  return photo;
};

export const findPhotosByIds = async (ids: string[]) => {
  if (ids.length === 0) return [];
  return db.select().from(vehiclePhotos).where(inArray(vehiclePhotos.id, ids));
};

export const findVehicleByPlate = async (
  organizationId: string,
  plateNumberNormalized: string
): Promise<Vehicle | null> => {
  const [vehicle] = await db.select().from(vehicles).where(
    and(eq(vehicles.organizationId, organizationId), eq(vehicles.plateNumberNormalized, plateNumberNormalized))
  ).limit(1);
  return vehicle ?? null;
};

export const findOpenByVehicleOutsideTransaction = async (vehicleId: string) => {
  const [session] = await db.select().from(parkingSessions).where(
    and(eq(parkingSessions.vehicleId, vehicleId), notInArray(parkingSessions.status, OPEN_STATUSES_EXCLUDED))
  ).limit(1);
  return session ?? null;
};

export const findOpenByVehicle = async (
  vehicleId: string,
  tx: Tx
): Promise<ParkingSession | null> => {
  const [session] = await tx
    .select()
    .from(parkingSessions)
    .where(
      and(
        eq(parkingSessions.vehicleId, vehicleId),
        notInArray(parkingSessions.status, OPEN_STATUSES_EXCLUDED)
      )
    )
    .limit(1);
  return session ?? null;
};

export const insert = async (
  data: NewParkingSession,
  tx: Tx
): Promise<ParkingSession> => {
  const [session] = await tx.insert(parkingSessions).values(data).returning();
  return session;
};

export const update = async (
  sessionId: string,
  data: Partial<NewParkingSession>,
  tx: Tx
): Promise<ParkingSession | null> => {
  const [session] = await tx
    .update(parkingSessions)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(parkingSessions.id, sessionId))
    .returning();
  return session ?? null;
};

/**
 * Atomically increments and returns today's ticket sequence for the organization.
 * One statement, so concurrent entries can never receive the same number. The counter row
 * stays locked until the surrounding transaction ends: call this as late as possible.
 */
export const nextTicketSequence = async (
  tx: Tx,
  organizationId: string,
  ticketDate: string
): Promise<number> => {
  const [row] = await tx
    .insert(ticketCounters)
    .values({ organizationId, ticketDate, lastValue: 1 })
    .onConflictDoUpdate({
      target: [ticketCounters.organizationId, ticketCounters.ticketDate],
      set: { lastValue: sql`${ticketCounters.lastValue} + 1` },
    })
    .returning({ lastValue: ticketCounters.lastValue });
  return row.lastValue;
};

// ---------------------------------------------------------------------------
// Vehicles: written ONLY from the parking-session entry flow
// ---------------------------------------------------------------------------

export interface VehicleUpsertInput {
  organizationId: string;
  plateNumberNormalized: string;
  displayPlate: string;
  vehicleType: VehicleType;
  ownerName: string | null;
  ownerPhone: string | null;
}

/**
 * Creates the vehicle on its first visit and returns the existing one afterwards, in a single
 * atomic INSERT ... ON CONFLICT on the unique (organization_id, plate_number_normalized) index.
 *
 * - Two simultaneous entries for the same new plate can never create two rows: the second insert
 *   waits for the first transaction and then takes the conflict path.
 * - An existing vehicle is reused as is. Its vehicle type and owner details are NOT overwritten;
 *   owner name / phone are filled in only when the stored value is empty.
 * - `isNew` uses the `xmax = 0` check: true only for a row inserted by this statement.
 */
export const upsertVehicle = async (
  tx: Tx,
  data: VehicleUpsertInput
): Promise<{ vehicle: Vehicle; isNewVehicle: boolean }> => {
  const filledName = sql`((${vehicles.ownerName} IS NULL OR ${vehicles.ownerName} = '') AND NULLIF(EXCLUDED.owner_name, '') IS NOT NULL)`;
  const filledPhone = sql`((${vehicles.ownerPhone} IS NULL OR ${vehicles.ownerPhone} = '') AND NULLIF(EXCLUDED.owner_phone, '') IS NOT NULL)`;

  const [result] = await tx
    .insert(vehicles)
    .values(data)
    .onConflictDoUpdate({
      target: [vehicles.organizationId, vehicles.plateNumberNormalized],
      set: {
        // Stored value wins; the new value is used only when the stored one is empty.
        ownerName: sql`COALESCE(NULLIF(${vehicles.ownerName}, ''), NULLIF(EXCLUDED.owner_name, ''))`,
        ownerPhone: sql`COALESCE(NULLIF(${vehicles.ownerPhone}, ''), NULLIF(EXCLUDED.owner_phone, ''))`,
        updatedAt: sql`CASE WHEN ${filledName} OR ${filledPhone} THEN now() ELSE ${vehicles.updatedAt} END`,
      },
    })
    .returning({
      ...getTableColumns(vehicles),
      isNew: sql<boolean>`(xmax = 0)`.mapWith(Boolean),
    });

  const { isNew, ...vehicle } = result;
  return { vehicle, isNewVehicle: isNew };
};
