import { db } from "@/db/index.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { AuditService } from "@/shared/services/audit.service.js";
import * as lotRepo from "@/modules/lots/lot.repo.js";
import type { AuthUser } from "@/types/auth.t.js";
import type { Tx } from "@/types/db.t.js";
import type {
  ParkingSlot,
  NewParkingSlot,
} from "@/db/schemas/slot.schema.js";
import * as slotRepo from "./slot.repo.js";
import {
  generateSlotNumbers,
  isValidManualSlotStatusTransition,
} from "./slot.utils.js";
import type {
  CreateSlotInput,
  BulkCreateSlotsInput,
  UpdateSlotInput,
  ListSlotsQuery,
  ListSlotsResult,
} from "./slot.types.js";
import type { AuditContext } from "@/modules/lots/lot.types.js";

/**
 * SERVICE: Handles Business Rules for Parking Slots.
 */

const assertLotAccess = async (
  user: AuthUser,
  lotId: string,
  tx?: Tx,
  options?: lotRepo.LotAccessOptions
) => {
  if (!user.organizationId && user.role !== "SUPER_ADMIN") {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }

  const isAccessible = await lotRepo.isLotAccessible(user, lotId, tx, options);
  if (!isAccessible) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }
};

export const listSlots = async (
  user: AuthUser,
  lotId: string,
  filters: ListSlotsQuery
): Promise<ListSlotsResult> => {
  await assertLotAccess(user, lotId, undefined, {
    allowUnassignedAttendantLots: true,
  });

  const summary = await slotRepo.getLotSlotCounts(lotId);
  const slots = await slotRepo.listByLot(lotId, filters);

  return {
    summary,
    slots,
  };
};

export const createSlot = async (
  user: AuthUser,
  lotId: string,
  input: CreateSlotInput,
  context?: AuditContext
): Promise<ParkingSlot> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }

  return await db.transaction(async (tx) => {
    await assertLotAccess(user, lotId, tx);

    const existing = await slotRepo.findBySlotNumber(
      lotId,
      input.slotNumber,
      tx
    );
    if (existing) {
      throw new AppError(
        ERROR_CODES.SLOT_NUMBER_EXISTS,
        "A slot with this number already exists in this lot."
      );
    }

    const [slot] = await slotRepo.insertMany(
      [
        {
          lotId,
          slotNumber: input.slotNumber,
          vehicleType: input.vehicleType,
          status: "AVAILABLE",
          version: 0,
        },
      ],
      tx
    );

    await AuditService.log(tx, {
      organizationId: user.organizationId!,
      actorUserId: user.id,
      action: "SLOT_CREATED",
      entityType: "PARKING_SLOT",
      entityId: slot.id,
      metadata: {
        lotId,
        slotNumber: slot.slotNumber,
        vehicleType: slot.vehicleType,
        status: slot.status,
      },
      ipAddress: context?.ip,
    });

    return slot;
  });
};

export const bulkCreate = async (
  user: AuthUser,
  lotId: string,
  input: BulkCreateSlotsInput,
  context?: AuditContext
): Promise<{ count: number; slots: ParkingSlot[] }> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  }

  const slotNumbers = generateSlotNumbers(input);

  return await db.transaction(async (tx) => {
    await assertLotAccess(user, lotId, tx);

    const existingNumbers = await slotRepo.findExistingSlotNumbers(
      lotId,
      slotNumbers,
      tx
    );

    if (existingNumbers.length > 0) {
      throw new AppError(
        ERROR_CODES.SLOT_NUMBER_EXISTS,
        `One or more slot numbers already exist in this lot: ${existingNumbers.join(", ")}`
      );
    }

    const newSlots: NewParkingSlot[] = slotNumbers.map((slotNumber) => ({
      lotId,
      slotNumber,
      vehicleType: input.vehicleType,
      status: "AVAILABLE",
      version: 0,
    }));

    const slots = await slotRepo.insertMany(newSlots, tx);

    await AuditService.log(tx, {
      organizationId: user.organizationId!,
      actorUserId: user.id,
      action: "SLOT_CREATED",
      entityType: "PARKING_SLOT",
      entityId: lotId,
      metadata: {
        bulk: true,
        count: slots.length,
        prefix: input.prefix,
        start: input.start,
        vehicleType: input.vehicleType,
        firstSlot: slots[0]?.slotNumber,
        lastSlot: slots[slots.length - 1]?.slotNumber,
      },
      ipAddress: context?.ip,
    });

    return {
      count: slots.length,
      slots,
    };
  });
};

export const updateSlot = async (
  user: AuthUser,
  slotId: string,
  input: UpdateSlotInput,
  context?: AuditContext
): Promise<ParkingSlot> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
  }

  return await db.transaction(async (tx) => {
    const current = await slotRepo.findById(
      slotId,
      user.organizationId!,
      tx
    );

    if (!current) {
      throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
    }

    // Role-based lot assignment check for MANAGER
    if (user.role === "MANAGER") {
      const assignedLotIds = await lotRepo.getUserAssignedLotIds(user.id, tx);
      if (assignedLotIds.length > 0 && !assignedLotIds.includes(current.lotId)) {
        throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
      }
    }

    // OCCUPIED slots cannot be modified
    if (current.status === "OCCUPIED") {
      throw new AppError(
        ERROR_CODES.SLOT_OCCUPIED,
        "Slot is currently occupied and cannot be modified."
      );
    }

    // Manual change to OCCUPIED is strictly forbidden
    if (input.status === "OCCUPIED") {
      throw new AppError(
        ERROR_CODES.INVALID_SLOT_STATUS_CHANGE,
        "Status OCCUPIED is reserved for parking session operations."
      );
    }

    // Validate manual status transition (only AVAILABLE <-> OUT_OF_SERVICE allowed)
    if (input.status && input.status !== current.status) {
      const allowed = isValidManualSlotStatusTransition(
        current.status,
        input.status
      );
      if (!allowed) {
        throw new AppError(
          ERROR_CODES.INVALID_SLOT_STATUS_CHANGE,
          "Only transitions between AVAILABLE and OUT_OF_SERVICE are permitted manually."
        );
      }
    }

    // Check duplicate slotNumber if slotNumber is being changed
    if (input.slotNumber && input.slotNumber !== current.slotNumber) {
      const conflict = await slotRepo.findBySlotNumber(
        current.lotId,
        input.slotNumber,
        tx
      );
      if (conflict && conflict.id !== slotId) {
        throw new AppError(
          ERROR_CODES.SLOT_NUMBER_EXISTS,
          "A slot with this number already exists in this lot."
        );
      }
    }

    const updated = await slotRepo.update(slotId, input, tx);
    if (!updated) {
      throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
    }

    // Write audit events
    if (input.status && input.status !== current.status) {
      await AuditService.log(tx, {
        organizationId: user.organizationId!,
        actorUserId: user.id,
        action: "SLOT_STATUS_CHANGED",
        entityType: "PARKING_SLOT",
        entityId: slotId,
        metadata: {
          lotId: current.lotId,
          previousStatus: current.status,
          newStatus: input.status,
        },
        ipAddress: context?.ip,
      });
    }

    if (input.slotNumber || input.vehicleType) {
      await AuditService.log(tx, {
        organizationId: user.organizationId!,
        actorUserId: user.id,
        action: "SLOT_UPDATED",
        entityType: "PARKING_SLOT",
        entityId: slotId,
        metadata: {
          lotId: current.lotId,
          changes: input,
          previousState: {
            slotNumber: current.slotNumber,
            vehicleType: current.vehicleType,
          },
        },
        ipAddress: context?.ip,
      });
    }

    return updated;
  });
};

export const deleteSlot = async (
  user: AuthUser,
  slotId: string,
  context?: AuditContext
): Promise<void> => {
  if (!user.organizationId) {
    throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
  }

  return await db.transaction(async (tx) => {
    const current = await slotRepo.findById(
      slotId,
      user.organizationId!,
      tx
    );

    if (!current) {
      throw new AppError(ERROR_CODES.SLOT_NOT_FOUND);
    }

    // An OCCUPIED slot cannot be deleted
    if (current.status === "OCCUPIED") {
      throw new AppError(
        ERROR_CODES.SLOT_OCCUPIED,
        "Slot is currently occupied and cannot be deleted."
      );
    }

    // Hard delete check for past parking session history
    const hasHistory = await slotRepo.hasSessionHistory(slotId, tx);
    if (hasHistory) {
      throw new AppError(
        ERROR_CODES.SLOT_HAS_HISTORY,
        "Slot has existing parking session history and cannot be deleted."
      );
    }

    await slotRepo.deleteById(slotId, tx);

    await AuditService.log(tx, {
      organizationId: user.organizationId!,
      actorUserId: user.id,
      action: "SLOT_DELETED",
      entityType: "PARKING_SLOT",
      entityId: slotId,
      metadata: {
        lotId: current.lotId,
        slotNumber: current.slotNumber,
        vehicleType: current.vehicleType,
        status: current.status,
      },
      ipAddress: context?.ip,
    });
  });
};

/**
 * Reusable function exposed for future parking session allocation.
 * Acquires a row lock with SELECT ... FOR UPDATE.
 */
export const lockSlotForAllocation = async (
  tx: Tx,
  slotId: string
): Promise<ParkingSlot | null> => {
  return await slotRepo.lockSlotForAllocation(tx, slotId);
};
