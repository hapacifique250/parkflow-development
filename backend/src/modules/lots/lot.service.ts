import { db } from "@/db/index.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { AuditService } from "@/shared/services/audit.service.js";
import type { AuthUser } from "@/types/auth.t.js";
import type { ParkingLot } from "@/db/schemas/lot.schema.js";
import * as lotRepo from "./lot.repo.js";
import type {
  CreateLotInput,
  UpdateLotInput,
  LotWithCounts,
  AuditContext,
} from "./lot.types.js";

export const listAccessibleLots = async (
  user: AuthUser
): Promise<LotWithCounts[]> => {
  if (!user.organizationId && user.role !== "SUPER_ADMIN") {
    return [];
  }

  // Owners and attendants see every organization lot; SUPER_ADMIN sees all lots.
  if (
    user.role === "PARKING_OWNER" ||
    user.role === "SUPER_ADMIN" ||
    user.role === "ATTENDANT"
  ) {
    return await lotRepo.listWithCounts(user);
  }

  // Managers and cashiers see assigned lots, except unassigned managers retain org-wide access.
  const assignedLotIds = await lotRepo.getUserAssignedLotIds(user.id);
  if (assignedLotIds.length === 0 && user.role !== "MANAGER") {
    return [];
  }

  return await lotRepo.listWithCounts(
    user,
    assignedLotIds.length > 0 ? assignedLotIds : undefined
  );
};

export const getLotById = async (
  user: AuthUser,
  lotId: string
): Promise<LotWithCounts> => {
  const accessible = await lotRepo.isLotAccessible(user, lotId, undefined, {
    allowUnassignedAttendantLots: true,
  });
  if (!accessible) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND, "Parking lot not found or access denied");
  }

  const lot = await lotRepo.findByIdWithCounts(lotId, user.organizationId!);
  if (!lot) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND, "Parking lot not found");
  }

  return lot;
};

export const createLot = async (
  user: AuthUser,
  input: CreateLotInput,
  context?: AuditContext
): Promise<ParkingLot> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.FORBIDDEN, "Organization context required");
  }

  return await db.transaction(async (tx) => {
    const lot = await lotRepo.create(
      {
        organizationId: user.organizationId!,
        name: input.name,
        address: input.address ?? null,
        status: input.status,
      },
      tx
    );

    await AuditService.log(tx, {
      organizationId: user.organizationId!,
      actorUserId: user.id,
      action: "LOT_CREATED",
      entityType: "PARKING_LOT",
      entityId: lot.id,
      metadata: {
        name: lot.name,
        address: lot.address,
        status: lot.status,
      },
      ipAddress: context?.ip,
    });

    return lot;
  });
};

export const updateLot = async (
  user: AuthUser,
  lotId: string,
  input: UpdateLotInput,
  context?: AuditContext
): Promise<ParkingLot> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }

  return await db.transaction(async (tx) => {
    const existing = await lotRepo.findById(lotId, user.organizationId!, tx);
    if (!existing) {
      throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
    }

    // Guard: Deactivating lot requires all slots to be non-OCCUPIED
    if (input.status === "INACTIVE" && existing.status === "ACTIVE") {
      const hasOccupied = await lotRepo.hasOccupiedSlots(lotId, tx);
      if (hasOccupied) {
        throw new AppError(
          ERROR_CODES.LOT_HAS_OCCUPIED_SLOTS,
          "Cannot deactivate parking lot while it contains occupied slots."
        );
      }
    }

    const updated = await lotRepo.update(
      lotId,
      user.organizationId!,
      input,
      tx
    );

    if (!updated) {
      throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
    }

    await AuditService.log(tx, {
      organizationId: user.organizationId!,
      actorUserId: user.id,
      action: "LOT_UPDATED",
      entityType: "PARKING_LOT",
      entityId: lotId,
      metadata: {
        changes: input,
        previousState: {
          name: existing.name,
          address: existing.address,
          status: existing.status,
        },
      },
      ipAddress: context?.ip,
    });

    return updated;
  });
};
