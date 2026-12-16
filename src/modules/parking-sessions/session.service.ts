import { db } from "@/db/index.js";
import { config } from "@/config/env.js";
import { storage } from "@/shared/services/storage/index.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { AuditService } from "@/shared/services/audit.service.js";
import * as lotRepo from "@/modules/lots/lot.repo.js";
import { isLotActive } from "@/modules/lots/lot.utils.js";
import * as slotRepo from "@/modules/slots/slot.repo.js";
import { displayPlate, normalizePhone, normalizePlate } from "@/utils/vehicle-identity.js";
import * as pricingService from "@/modules/pricing-rules/pricing.service.js";
import type { AuthUser } from "@/types/auth.t.js";
import type { Tx } from "@/types/db.t.js";
import type { ParkingSession, SessionStatus } from "@/db/schemas/parking-session.schema.js";
import type { NewVehiclePhoto } from "@/db/schemas/vehicle-photo.schema.js";
import * as repo from "./session.repo.js";
import { processPhoto, type ProcessedPhoto } from "./photo.service.js";
import {
  MANUAL_COMPLETION_STATUSES,
  assertTransition,
  elapsedMinutes,
  formatTicketNumber,
  getPgError,
  getTicketDate,
  isSlotCompatible,
  toPricingVehicleType,
  toStoredPricing,
} from "./session.utils.js";
import type {
  CheckoutResult,
  CheckoutSummary,
  CreateEntryInput,
  EntryResult,
  ListActiveQuery,
  ReasonBody,
  SearchSessionsQuery,
  SessionAuditContext,
  SessionListResult,
  SessionListView,
  SessionView,
  PhotoView,
  StoredPricing,
} from "./session.types.js";

/**
 * A checkout whose fee is zero (e.g. inside the grace period) has nothing to pay, so the session
 * is closed and the slot released in the same transaction. Set to false if you would rather force
 * every exit through the payment flow.
 */
export const AUTO_COMPLETE_ZERO_FEE = true;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const toPhone = (value: string | null | undefined): string | null =>
  value ? normalizePhone(value, config.auth.defaultCountryCode) : null;

const requireOrganizationId = (user: AuthUser): string => {
  if (!user.organizationId) throw new AppError(ERROR_CODES.FORBIDDEN);
  return user.organizationId;
};

const hasSessionLotAccess = (user: AuthUser, lotId: string, tx?: Tx): Promise<boolean> =>
  lotRepo.isLotAccessible(user, lotId, tx, {
    allowUnassignedAttendantLots: true,
  });

const notFound = () => new AppError(ERROR_CODES.SESSION_NOT_FOUND);

const buildQrPayload = (ticketNumber: string): string =>
  `${config.auth.webAppUrl}/s/${encodeURIComponent(ticketNumber)}`;

const readStoredPricing = (session: ParkingSession): StoredPricing | null =>
  (session.pricingSnapshot as unknown as StoredPricing | null) ?? null;

export const toSessionView = (row: repo.SessionRow, now: Date): SessionView => {
  const { session, vehicle, slot, lot } = row;
  const stored = readStoredPricing(session);
  return {
    id: session.id,
    ticketNumber: session.ticketNumber,
    status: session.status,
    entryTime: session.entryTime,
    exitTime: session.exitTime,
    elapsedMinutes: elapsedMinutes(session.entryTime, session.exitTime ?? now),
    durationMinutes: session.durationMinutes,
    amountDue: session.amountDue,
    currency: stored?.rule.currency ?? null,
    entryPhoto: null,
    exitPhoto: null,
    pricingRuleId: session.pricingRuleId,
    closeReason: session.closeReason,
    createdBy: session.createdBy,
    closedBy: session.closedBy,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    lot: { id: lot.id, name: lot.name },
    slot: { id: slot.id, slotNumber: slot.slotNumber },
    vehicle: {
      id: vehicle.id,
      plateNumber: vehicle.displayPlate,
      plateNumberNormalized: vehicle.plateNumberNormalized,
      vehicleType: vehicle.vehicleType,
      ownerName: vehicle.ownerName,
      ownerPhone: vehicle.ownerPhone,
    },
  };
};

const attachSignedPhotos = async (view: SessionView, session: ParkingSession): Promise<SessionView> => {
  const photoIds = [session.entryPhotoId, session.exitPhotoId].filter((id): id is string => Boolean(id));
  const photos = await repo.findPhotosByIds(photoIds);
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const livePhotos = photos.filter((photo) => !photo.deletedAt);
  const urls = await storage.createSignedUrls(
    livePhotos.map((photo) => photo.objectKey),
    config.storage.signedUrlTtlSeconds
  );
  const expiresAt = new Date(Date.now() + config.storage.signedUrlTtlSeconds * 1000);
  const shape = (id: string | null): PhotoView | null => {
    if (!id) return null;
    const photo = byId.get(id);
    if (!photo) throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    if (photo.deletedAt) return { id: photo.id, deleted: true };
    const url = urls.get(photo.objectKey);
    if (!url) throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    return {
      id: photo.id,
      url,
      expiresAt,
      width: photo.width,
      height: photo.height,
      byteSize: photo.byteSize,
      capturedAt: photo.createdAt,
    };
  };
  return {
    ...view,
    entryPhoto: shape(session.entryPhotoId),
    exitPhoto: shape(session.exitPhotoId),
  };
};

const toSessionListView = (row: repo.SessionRow, now: Date): SessionListView => {
  const { entryPhoto: _entryPhoto, exitPhoto: _exitPhoto, ...view } = toSessionView(row, now);
  return {
    ...view,
    hasEntryPhoto: Boolean(_entryPhoto || row.session.entryPhotoId),
    hasExitPhoto: Boolean(_exitPhoto || row.session.exitPhotoId),
  };
};

const removeUploadedOrphan = async (key: string): Promise<void> => {
  try {
    await storage.remove([key]);
  } catch {
    console.error(`PHOTO_ORPHAN_OBJECT: could not remove uploaded object ${key}`);
  }
};

const photoRecord = (
  photo: ProcessedPhoto,
  organizationId: string,
  lotId: string,
  captureType: "ENTRY" | "EXIT",
  uploadedBy: string
): NewVehiclePhoto => ({
  organizationId,
  lotId,
  captureType,
  objectKey: photo.objectKey,
  contentType: photo.contentType,
  byteSize: photo.byteSize,
  width: photo.width,
  height: photo.height,
  checksumSha256: photo.checksumSha256,
  uploadedBy,
});

const buildSummary = (view: SessionView, session: ParkingSession): CheckoutSummary => {
  const stored = readStoredPricing(session);
  const amountDue = session.amountDue ?? 0;
  return {
    ticketNumber: view.ticketNumber,
    plateNumber: view.vehicle.plateNumber,
    entryTime: view.entryTime,
    exitTime: view.exitTime,
    durationMinutes: view.durationMinutes,
    amountDue,
    currency: stored?.rule.currency ?? null,
    capped: stored?.capped ?? false,
    breakdown: stored?.breakdown ?? [],
    requiresPayment: amountDue > 0,
  };
};

/** Loads a session view and enforces organization + lot access. Missing and forbidden both 404. */
const loadAccessibleView = async (
  user: AuthUser,
  sessionId: string,
  tx?: Tx
): Promise<repo.SessionRow> => {
  const organizationId = requireOrganizationId(user);
  const row = await repo.findViewById(sessionId, organizationId, tx);
  if (!row) throw notFound();
  if (!(await hasSessionLotAccess(user, row.session.lotId, tx))) throw notFound();
  return row;
};

/** Which lots may this user list? `null` means none at all. */
const resolveScope = async (
  user: AuthUser,
  lotId?: string
): Promise<repo.SessionScope | null> => {
  const organizationId = requireOrganizationId(user);

  if (lotId) {
    if (!(await hasSessionLotAccess(user, lotId))) {
      throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
    }
    return { organizationId, lotIds: [lotId] };
  }

  if (user.role === "PARKING_OWNER" || user.role === "ATTENDANT") {
    return { organizationId };
  }

  const assigned = await lotRepo.getUserAssignedLotIds(user.id);
  if (user.role === "MANAGER" && assigned.length === 0) return { organizationId };
  if (assigned.length === 0) return null;
  return { organizationId, lotIds: assigned };
};

/** Translates database constraint violations into API errors (raised outside the transaction). */
const mapConstraintError = (err: unknown): unknown => {
  if (err instanceof AppError) return err;
  const pg = getPgError(err);
  if (pg?.code === "23505") {
    const constraint = pg.constraint ?? "";
    if (constraint.includes("open_slot")) return new AppError(ERROR_CODES.SLOT_NOT_AVAILABLE);
    if (constraint.includes("open_vehicle")) return new AppError(ERROR_CODES.VEHICLE_ALREADY_PARKED);
    if (constraint.includes("idempotency")) return new AppError(ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT);
  }
  return err;
};

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

export const createEntry = async (
  user: AuthUser,
  input: CreateEntryInput,
  photoBuffer: Buffer,
  context?: SessionAuditContext
): Promise<EntryResult> => {
  const organizationId = requireOrganizationId(user);
  const plateNormalized = normalizePlate(input.plateNumber);
  const ownerPhone = toPhone(input.ownerPhone);
  const ownerName = input.ownerName?.trim() || null;

  const replayIfPresent = async (): Promise<EntryResult | null> => {
    if (!input.idempotencyKey) return null;
    const existing = await repo.findByIdempotencyKey(organizationId, input.idempotencyKey);
    if (!existing) return null;
    const row = await repo.findViewById(existing.id, organizationId);
    if (
      !row ||
      existing.slotId !== input.slotId ||
      row.vehicle.plateNumberNormalized !== plateNormalized ||
      !(await hasSessionLotAccess(user, existing.lotId))
    ) {
      throw new AppError(ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT);
    }
    const session = await attachSignedPhotos(toSessionView(row, new Date()), row.session);
    return {
      session,
      vehicle: session.vehicle,
      isNewVehicle: row.vehicle.createdAt.getTime() === row.session.createdAt.getTime(),
      replayed: true,
      vehicleTypeMismatch: false,
      qrPayload: buildQrPayload(existing.ticketNumber),
    };
  };

  const precheckedReplay = await replayIfPresent();
  if (precheckedReplay) return precheckedReplay;

  if (!(await hasSessionLotAccess(user, input.lotId))) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }
  const lot = await lotRepo.findById(input.lotId, organizationId);
  if (!lot) throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  if (!isLotActive(lot)) throw new AppError(ERROR_CODES.LOT_INACTIVE);
  const fastSlot = await slotRepo.findById(input.slotId, organizationId);
  if (!fastSlot || fastSlot.lotId !== input.lotId) throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
  if (fastSlot.status !== "AVAILABLE") throw new AppError(ERROR_CODES.SLOT_NOT_AVAILABLE);
  const knownVehicle = await repo.findVehicleByPlate(organizationId, plateNormalized);
  const resolvedVehicleType = knownVehicle?.vehicleType ?? input.vehicleType;
  toPricingVehicleType(resolvedVehicleType);
  if (!isSlotCompatible(fastSlot.vehicleType, resolvedVehicleType)) {
    throw new AppError(ERROR_CODES.SLOT_TYPE_MISMATCH);
  }
  if (knownVehicle) {
    const open = await repo.findOpenByVehicleOutsideTransaction(knownVehicle.id);
    if (open) {
      throw new AppError(
        ERROR_CODES.VEHICLE_ALREADY_PARKED,
        `Vehicle ${knownVehicle.displayPlate} already has an open parking session (ticket ${open.ticketNumber}, status ${open.status}).`,
        { sessionId: open.id, ticketNumber: open.ticketNumber, status: open.status }
      );
    }
  }

  const processed = await processPhoto(photoBuffer, {
    organizationId,
    lotId: input.lotId,
    captureType: "ENTRY",
  });
  try {
    await storage.upload(processed.objectKey, processed.processedBuffer, processed.contentType);
  } catch (error) {
    await removeUploadedOrphan(processed.objectKey);
    throw error;
  }

  let result: EntryResult;
  try {
    result = await db.transaction(async (tx): Promise<EntryResult> => {
      // 1. Access + lot state (before taking any lock on rows that may belong to someone else).
      if (!(await hasSessionLotAccess(user, input.lotId, tx))) {
        throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
      }
      const lot = await lotRepo.findById(input.lotId, organizationId, tx);
      if (!lot) throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
      if (!isLotActive(lot)) throw new AppError(ERROR_CODES.LOT_INACTIVE);

      // 2. Lock the slot row. Concurrent entries for the same slot queue up here.
      const slot = await slotRepo.lockSlotForAllocation(tx, input.slotId);
      if (!slot || slot.lotId !== input.lotId) throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);

      // 3. Idempotency replay. Checked after the lock so two racing requests with the same key
      //    resolve to the same session instead of one of them failing with "slot not available".
      if (input.idempotencyKey) {
        const existing = await repo.findByIdempotencyKey(organizationId, input.idempotencyKey, tx);
        if (existing) {
          const view = await repo.findViewById(existing.id, organizationId, tx);
          if (
            !view ||
            existing.slotId !== input.slotId ||
            view.vehicle.plateNumberNormalized !== plateNormalized
          ) {
            throw new AppError(ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT);
          }
          const replayView = toSessionView(view, new Date());
          return {
            session: replayView,
            vehicle: replayView.vehicle,
            // The vehicle row and the session row get the same now() when they are created in the
            // same transaction, so equal timestamps mean this entry created the vehicle.
            isNewVehicle: view.vehicle.createdAt.getTime() === view.session.createdAt.getTime(),
            replayed: true,
            vehicleTypeMismatch: false,
            qrPayload: buildQrPayload(existing.ticketNumber),
          };
        }
      }

      // 4. Slot must be free.
      if (slot.status !== "AVAILABLE") throw new AppError(ERROR_CODES.SLOT_NOT_AVAILABLE);

      // 5. Vehicle: created automatically on the first visit, reused afterwards. One atomic upsert
      //    inside this transaction, so a failed entry never leaves a vehicle behind and two
      //    simultaneous entries for the same new plate can't create two vehicles.
      const { vehicle, isNewVehicle } = await repo.upsertVehicle(tx, {
        organizationId,
        plateNumberNormalized: plateNormalized,
        displayPlate: displayPlate(input.plateNumber),
        vehicleType: input.vehicleType,
        ownerName,
        ownerPhone,
      });
      const vehicleTypeMismatch = !isNewVehicle && vehicle.vehicleType !== input.vehicleType;

      toPricingVehicleType(vehicle.vehicleType); // refuse vehicles the pricing engine can't bill
      if (!isSlotCompatible(slot.vehicleType, vehicle.vehicleType)) {
        throw new AppError(
          ERROR_CODES.SLOT_TYPE_MISMATCH,
          `Slot ${slot.slotNumber} is reserved for ${slot.vehicleType} vehicles; this vehicle is a ${vehicle.vehicleType}.`
        );
      }

      // A vehicle that still has an open session (ACTIVE or any later, not yet closed state)
      // is still on the premises and can't enter again.
      const open = await repo.findOpenByVehicle(vehicle.id, tx);
      if (open) {
        throw new AppError(
          ERROR_CODES.VEHICLE_ALREADY_PARKED,
          `Vehicle ${vehicle.displayPlate} already has an open parking session (ticket ${open.ticketNumber}, status ${open.status}).`,
          { sessionId: open.id, ticketNumber: open.ticketNumber, status: open.status }
        );
      }

      // 6. Ticket (as late as possible: the counter row is locked until commit).
      const now = new Date();
      const ticketDate = getTicketDate(now);
      const sequence = await repo.nextTicketSequence(tx, organizationId, ticketDate);
      const ticketNumber = formatTicketNumber(ticketDate, sequence);

      // 7. Session + slot + audit, all in this one transaction. entry_time is the server clock.
      const photo = await repo.insertPhoto(photoRecord(processed, organizationId, input.lotId, "ENTRY", user.id), tx);
      const session = await repo.insert(
        {
          organizationId,
          lotId: input.lotId,
          slotId: slot.id,
          vehicleId: vehicle.id,
          ticketNumber,
          entryTime: now,
          entryPhotoId: photo.id,
          status: "ACTIVE",
          idempotencyKey: input.idempotencyKey ?? null,
          createdBy: user.id,
        },
        tx
      );

      const occupied = await slotRepo.update(slot.id, { status: "OCCUPIED" }, tx);
      if (!occupied) throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);

      await AuditService.log(tx, {
        organizationId,
        actorUserId: user.id,
        action: "SESSION_CREATED",
        entityType: "PARKING_SESSION",
        entityId: session.id,
        metadata: {
          ticketNumber,
          lotId: input.lotId,
          slotId: slot.id,
          slotNumber: slot.slotNumber,
          plateNumberNormalized: vehicle.plateNumberNormalized,
          vehicleType: vehicle.vehicleType,
          vehicleId: vehicle.id,
          isNewVehicle,
          vehicleTypeMismatch,
          photoId: photo.id,
          objectKey: processed.objectKey,
        },
        ipAddress: context?.ip,
      });

      if (isNewVehicle) {
        await AuditService.log(tx, {
          organizationId,
          actorUserId: user.id,
          action: "VEHICLE_CREATED",
          entityType: "VEHICLE",
          entityId: vehicle.id,
          metadata: {
            plateNumberNormalized: vehicle.plateNumberNormalized,
            vehicleType: vehicle.vehicleType,
            sessionId: session.id,
            ticketNumber,
          },
          ipAddress: context?.ip,
        });
      }

      const view = await repo.findViewById(session.id, organizationId, tx);
      if (!view) throw notFound();
      const created = toSessionView(view, now);
      return {
        session: created,
        vehicle: created.vehicle,
        isNewVehicle,
        replayed: false,
        vehicleTypeMismatch,
        qrPayload: buildQrPayload(ticketNumber),
      };
    });
  } catch (err) {
    await removeUploadedOrphan(processed.objectKey);
    throw mapConstraintError(err);
  }
  if (result.replayed) await removeUploadedOrphan(processed.objectKey);
  const committed = await loadAccessibleView(user, result.session.id);
  result.session = await attachSignedPhotos(toSessionView(committed, new Date()), committed.session);
  result.vehicle = result.session.vehicle;
  return result;
};

// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

const emptyList = (page: number, pageSize: number): SessionListResult => ({
  sessions: [],
  page,
  pageSize,
  total: 0,
});

export const listActive = async (
  user: AuthUser,
  query: ListActiveQuery
): Promise<SessionListResult> => {
  const scope = await resolveScope(user, query.lotId);
  if (!scope) return emptyList(query.page, query.pageSize);

  const { rows, total } = await repo.search(scope, {
    openOnly: true,
    offset: (query.page - 1) * query.pageSize,
    limit: query.pageSize,
  });
  const now = new Date();
  return {
    sessions: rows.map((row) => toSessionListView(row, now)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
};

export const search = async (
  user: AuthUser,
  query: SearchSessionsQuery
): Promise<SessionListResult> => {
  const scope = await resolveScope(user, query.lotId);
  if (!scope) return emptyList(query.page, query.pageSize);

  const { rows, total } = await repo.search(scope, {
    status: query.status,
    ticket: query.ticket?.toUpperCase(),
    plate: query.plate ? normalizePlate(query.plate) : undefined,
    phone: toPhone(query.phone) ?? undefined,
    slotNumber: query.slotNumber,
    from: query.from,
    to: query.to,
    offset: (query.page - 1) * query.pageSize,
    limit: query.pageSize,
  });
  const now = new Date();
  return {
    sessions: rows.map((row) => toSessionListView(row, now)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
};

export const getById = async (user: AuthUser, sessionId: string): Promise<SessionView> => {
  const row = await loadAccessibleView(user, sessionId);
  return attachSignedPhotos(toSessionView(row, new Date()), row.session);
};

// ---------------------------------------------------------------------------
// Closing a session (shared by completion and cancellation)
// ---------------------------------------------------------------------------

export interface CloseSessionParams {
  sessionId: string;
  organizationId: string;
  /** Null for system actors such as a verified payment webhook. */
  actorUserId: string | null;
  reason?: string | null;
  /** True for a manager-forced completion (payment exception). */
  manual?: boolean;
  ipAddress?: string | null;
}

const closeSession = async (
  tx: Tx,
  to: "COMPLETED" | "CANCELLED",
  params: CloseSessionParams
): Promise<ParkingSession> => {
  const session = await repo.findByIdForUpdate(params.sessionId, params.organizationId, tx);
  if (!session) throw notFound();
  assertTransition(session.status, to);

  const updated = await repo.update(
    session.id,
    { status: to, closedBy: params.actorUserId, closeReason: params.reason ?? null },
    tx
  );
  if (!updated) throw notFound();

  // Slot release happens in the SAME transaction as the status change.
  const released = await slotRepo.update(session.slotId, { status: "AVAILABLE" }, tx);
  if (!released) throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);

  await AuditService.log(tx, {
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    action: to === "COMPLETED" ? "SESSION_COMPLETED" : "SESSION_CANCELLED",
    entityType: "PARKING_SESSION",
    entityId: session.id,
    metadata: {
      ticketNumber: session.ticketNumber,
      previousStatus: session.status,
      amountDue: session.amountDue,
      manual: params.manual ?? false,
      reason: params.reason ?? null,
    },
    ipAddress: params.ipAddress,
  });
  return updated;
};

/**
 * Closes a session as COMPLETED and frees its slot. Must run inside the caller's transaction.
 * The Payments module calls this AFTER it has verified the payment (or authorized a cash
 * payment); this function does not check payments itself.
 */
export const completeSession = (tx: Tx, params: CloseSessionParams): Promise<ParkingSession> =>
  closeSession(tx, "COMPLETED", params);

export interface TransitionParams {
  sessionId: string;
  organizationId: string;
  to: Exclude<SessionStatus, "COMPLETED" | "CANCELLED">;
  actorUserId: string | null;
  ipAddress?: string | null;
}

/**
 * Non-terminal status change validated by the state machine (e.g. EXIT_PENDING -> PAYMENT_PENDING,
 * PAYMENT_PENDING -> PAYMENT_FAILED). For the Payments module. Must run inside a transaction.
 */
export const transitionSession = async (
  tx: Tx,
  params: TransitionParams
): Promise<ParkingSession> => {
  const session = await repo.findByIdForUpdate(params.sessionId, params.organizationId, tx);
  if (!session) throw notFound();
  assertTransition(session.status, params.to);

  const updated = await repo.update(session.id, { status: params.to }, tx);
  if (!updated) throw notFound();

  await AuditService.log(tx, {
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    action: "SESSION_STATUS_CHANGED",
    entityType: "PARKING_SESSION",
    entityId: session.id,
    metadata: { ticketNumber: session.ticketNumber, from: session.status, to: params.to },
    ipAddress: params.ipAddress,
  });
  return updated;
};

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------

export const checkout = async (
  user: AuthUser,
  sessionId: string,
  photoBuffer: Buffer,
  context?: SessionAuditContext
): Promise<CheckoutResult> => {
  const organizationId = requireOrganizationId(user);

  const before = await repo.findViewById(sessionId, organizationId);
  if (!before || !(await hasSessionLotAccess(user, before.session.lotId))) throw notFound();
  if (before.session.status === "EXIT_PENDING") {
    const view = await attachSignedPhotos(toSessionView(before, new Date()), before.session);
    return {
      session: view,
      summary: buildSummary(view, before.session),
      replayed: true,
      autoCompleted: false,
    };
  }
  if (before.session.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.INVALID_SESSION_TRANSITION,
      `A session in ${before.session.status} status cannot be checked out.`
    );
  }

  const processed = await processPhoto(photoBuffer, {
    organizationId,
    lotId: before.session.lotId,
    captureType: "EXIT",
  });
  try {
    await storage.upload(processed.objectKey, processed.processedBuffer, processed.contentType);
  } catch (error) {
    await removeUploadedOrphan(processed.objectKey);
    throw error;
  }

  let result: CheckoutResult;
  try {
    result = await db.transaction(async (tx): Promise<CheckoutResult> => {
    const locked = await repo.findByIdForUpdate(sessionId, organizationId, tx);
    if (!locked || !(await hasSessionLotAccess(user, locked.lotId, tx))) throw notFound();

    // Idempotent retry: a second checkout returns the same summary and never moves exit_time.
    if (locked.status === "EXIT_PENDING") {
      const row = await repo.findViewById(sessionId, organizationId, tx);
      if (!row) throw notFound();
      const view = toSessionView(row, new Date());
      return {
        session: view,
        summary: buildSummary(view, row.session),
        replayed: true,
        autoCompleted: false,
      };
    }
    if (locked.status !== "ACTIVE") {
      throw new AppError(
        ERROR_CODES.INVALID_SESSION_TRANSITION,
        `A session in ${locked.status} status cannot be checked out.`
      );
    }

    const before = await repo.findViewById(sessionId, organizationId, tx);
    if (!before) throw notFound();

    // Server clock only. Clamp so a clock difference between app servers can't produce a negative stay.
    const now = new Date();
    const exitTime = now.getTime() < locked.entryTime.getTime() ? locked.entryTime : now;

    // Throws PRICING_RULE_NOT_FOUND if nothing is configured; the transaction then changes nothing.
    const fee = await pricingService.calculateForSession(tx, {
      organizationId,
      lotId: locked.lotId,
      vehicleType: toPricingVehicleType(before.vehicle.vehicleType),
      entryTime: locked.entryTime,
      exitTime,
    });

    const photo = await repo.insertPhoto(
      photoRecord(processed, organizationId, locked.lotId, "EXIT", user.id),
      tx
    );
    const updated = await repo.update(
      locked.id,
      {
        status: "EXIT_PENDING",
        exitTime,
        exitPhotoId: photo.id,
        durationMinutes: fee.durationMinutes,
        amountDue: fee.amount,
        pricingRuleId: fee.pricingSnapshot.ruleId,
        pricingSnapshot: toStoredPricing(fee) as unknown as Record<string, unknown>,
      },
      tx
    );
    if (!updated) throw notFound();

    await AuditService.log(tx, {
      organizationId,
      actorUserId: user.id,
      action: "CHECKOUT_STARTED",
      entityType: "PARKING_SESSION",
      entityId: locked.id,
      metadata: {
        ticketNumber: locked.ticketNumber,
        durationMinutes: fee.durationMinutes,
        amountDue: fee.amount,
        pricingRuleId: fee.pricingSnapshot.ruleId,
        pricingRuleVersion: fee.pricingSnapshot.version,
        photoId: photo.id,
        objectKey: processed.objectKey,
      },
      ipAddress: context?.ip,
    });

    let autoCompleted = false;
    if (AUTO_COMPLETE_ZERO_FEE && fee.amount === 0) {
      await completeSession(tx, {
        sessionId: locked.id,
        organizationId,
        actorUserId: user.id,
        reason: "ZERO_FEE",
        ipAddress: context?.ip,
      });
      autoCompleted = true;
    }

    const row = await repo.findViewById(sessionId, organizationId, tx);
    if (!row) throw notFound();
    const view = toSessionView(row, now);
    return {
      session: view,
      summary: buildSummary(view, row.session),
      replayed: false,
      autoCompleted,
    };
    });
  } catch (error) {
    await removeUploadedOrphan(processed.objectKey);
    throw error;
  }

  if (result.replayed) await removeUploadedOrphan(processed.objectKey);
  const committed = await loadAccessibleView(user, sessionId);
  result.session = await attachSignedPhotos(toSessionView(committed, new Date()), committed.session);
  return result;
};

// ---------------------------------------------------------------------------
// Manual completion and cancellation (manager / owner)
// ---------------------------------------------------------------------------

export const completeManually = async (
  user: AuthUser,
  sessionId: string,
  input: ReasonBody,
  context?: SessionAuditContext
): Promise<SessionView> => {
  const organizationId = requireOrganizationId(user);

  await db.transaction(async (tx) => {
    const locked = await repo.findByIdForUpdate(sessionId, organizationId, tx);
    if (!locked || !(await hasSessionLotAccess(user, locked.lotId, tx))) throw notFound();

    if (!MANUAL_COMPLETION_STATUSES.includes(locked.status)) {
      throw new AppError(
        ERROR_CODES.INVALID_SESSION_TRANSITION,
        `A session in ${locked.status} status cannot be completed manually.`
      );
    }

    await completeSession(tx, {
      sessionId,
      organizationId,
      actorUserId: user.id,
      reason: input.reason,
      manual: true,
      ipAddress: context?.ip,
    });

  });
  const committed = await loadAccessibleView(user, sessionId);
  return attachSignedPhotos(toSessionView(committed, new Date()), committed.session);
};

export const cancel = async (
  user: AuthUser,
  sessionId: string,
  input: ReasonBody,
  context?: SessionAuditContext
): Promise<SessionView> => {
  const organizationId = requireOrganizationId(user);

  await db.transaction(async (tx) => {
    const locked = await repo.findByIdForUpdate(sessionId, organizationId, tx);
    if (!locked || !(await hasSessionLotAccess(user, locked.lotId, tx))) throw notFound();

    await closeSession(tx, "CANCELLED", {
      sessionId,
      organizationId,
      actorUserId: user.id,
      reason: input.reason,
      manual: true,
      ipAddress: context?.ip,
    });

  });
  const committed = await loadAccessibleView(user, sessionId);
  return attachSignedPhotos(toSessionView(committed, new Date()), committed.session);
};
