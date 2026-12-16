import { db } from "@/db/index.js";
import { AuditService } from "@/shared/services/audit.service.js";
import type { PricingRule } from "@/db/schemas/pricing-rule.schema.js";
import type { Tx } from "@/types/db.t.js";
import type { AuthUser } from "@/types/auth.t.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import * as lotRepo from "@/modules/lots/lot.repo.js";
import * as repo from "./pricing.repo.js";
import { calculateFee, type FeeCalculation } from "./pricing.utils.js";
import type {
  CreatePricingRuleInput,
  ListPricingRulesQuery,
  PricingAuditContext,
  PreviewPricingInput,
  ReplacePricingRuleInput,
} from "./pricing.types.js";

/** Fee calculation resolves the rule effective at the vehicle's entry timestamp. */
export const PRICING_RULE_RESOLUTION_TIME = "ENTRY_TIME";

interface CalculateForSessionInput {
  organizationId: string;
  lotId: string;
  vehicleType: Exclude<PricingRule["vehicleType"], "ANY">;
  entryTime: Date;
  exitTime: Date;
}

const requireOrganizationId = (user: AuthUser): string => {
  if (!user.organizationId) throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
  return user.organizationId;
};

const assertLotAccess = async (
  user: AuthUser,
  lotId: string,
  tx?: Tx
): Promise<void> => {
  const accessible = await lotRepo.isLotAccessible(user, lotId, tx);
  if (!accessible) throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
};

const assertNoOverlap = async (
  lotId: string,
  vehicleType: PricingRule["vehicleType"],
  effectiveFrom: Date,
  effectiveTo: Date | null,
  exceptId: string | undefined,
  tx: Tx
): Promise<void> => {
  const overlap = await repo.findOverlapping(
    lotId,
    vehicleType,
    effectiveFrom,
    effectiveTo,
    exceptId,
    tx
  );
  if (overlap) throw new AppError(ERROR_CODES.PRICING_RULE_OVERLAP);
};

export const list = async (
  user: AuthUser,
  lotId: string,
  filters: ListPricingRulesQuery
): Promise<PricingRule[]> => {
  await assertLotAccess(user, lotId);
  return await repo.listByLot(requireOrganizationId(user), lotId, filters);
};

const resolveRule = async (
  tx: Tx,
  organizationId: string,
  lotId: string,
  vehicleType: Exclude<PricingRule["vehicleType"], "ANY">,
  entryTime: Date,
  lock = false
): Promise<PricingRule> => {
  const rule = await repo.resolveForTime(
    organizationId,
    lotId,
    vehicleType,
    entryTime,
    tx,
    lock
  );
  if (!rule) throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
  return rule;
};

export const current = async (
  user: AuthUser,
  lotId: string,
  vehicleType: Exclude<PricingRule["vehicleType"], "ANY">
): Promise<PricingRule> => {
  await assertLotAccess(user, lotId);
  const organizationId = requireOrganizationId(user);
  return await db.transaction((tx) =>
    resolveRule(tx, organizationId, lotId, vehicleType, new Date())
  );
};

export const create = async (
  user: AuthUser,
  lotId: string,
  input: CreatePricingRuleInput,
  context?: PricingAuditContext
): Promise<PricingRule> => {
  const organizationId = requireOrganizationId(user);
  return await db.transaction(async (tx) => {
    await assertLotAccess(user, lotId, tx);
    if (!(await repo.lockLot(lotId, organizationId, tx))) {
      throw new AppError(ERROR_CODES.LOT_NOT_FOUND);
    }
    await assertNoOverlap(lotId, input.vehicleType, input.effectiveFrom, null, undefined, tx);
    const currency = await repo.getOrganizationCurrency(organizationId, tx);
    if (!currency) throw new AppError(ERROR_CODES.LOT_NOT_FOUND);

    const rule = await repo.create(
      {
        organizationId,
        lotId,
        vehicleType: input.vehicleType,
        gracePeriodMinutes: input.gracePeriodMinutes,
        firstBlockMinutes: input.firstBlockMinutes,
        firstBlockPrice: input.firstBlockPrice,
        additionalBlockMinutes: input.additionalBlockMinutes,
        additionalBlockPrice: input.additionalBlockPrice,
        dailyMaxPrice: input.dailyMaxPrice ?? null,
        currency,
        effectiveFrom: input.effectiveFrom,
        status: "ACTIVE",
        version: 1,
        createdBy: user.id,
      },
      tx
    );

    await AuditService.log(tx, {
      organizationId,
      actorUserId: user.id,
      action: "PRICING_RULE_CREATED",
      entityType: "PRICING_RULE",
      entityId: rule.id,
      metadata: { after: rule },
      ipAddress: context?.ip,
    });
    return rule;
  });
};

export const replace = async (
  user: AuthUser,
  id: string,
  input: ReplacePricingRuleInput,
  context?: PricingAuditContext
): Promise<PricingRule> => {
  const organizationId = requireOrganizationId(user);
  return await db.transaction(async (tx) => {
    const before = await repo.findById(organizationId, id, tx, true);
    if (!before) throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    await assertLotAccess(user, before.lotId, tx);
    if (!(await repo.lockLot(before.lotId, organizationId, tx))) {
      throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    }
    if (before.status !== "ACTIVE" || before.effectiveTo !== null) {
      throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    }
    if (input.vehicleType !== before.vehicleType) {
      throw new AppError(
        ERROR_CODES.VALIDATION_FAILED,
        "A replacement rule must keep the original vehicle type."
      );
    }
    if (input.effectiveFrom <= before.effectiveFrom) {
      throw new AppError(
        ERROR_CODES.VALIDATION_FAILED,
        "Replacement effectiveFrom must be later than the previous version."
      );
    }

    await assertNoOverlap(
      before.lotId,
      input.vehicleType,
      input.effectiveFrom,
      null,
      before.id,
      tx
    );
    const closed = await repo.closeWindow(before.id, input.effectiveFrom, tx);
    if (!closed) throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);

    const currency =
      (await repo.getOrganizationCurrency(organizationId, tx)) ?? before.currency;
    const after = await repo.create(
      {
        organizationId,
        lotId: before.lotId,
        vehicleType: input.vehicleType,
        gracePeriodMinutes: input.gracePeriodMinutes,
        firstBlockMinutes: input.firstBlockMinutes,
        firstBlockPrice: input.firstBlockPrice,
        additionalBlockMinutes: input.additionalBlockMinutes,
        additionalBlockPrice: input.additionalBlockPrice,
        dailyMaxPrice: input.dailyMaxPrice ?? null,
        currency,
        effectiveFrom: input.effectiveFrom,
        status: "ACTIVE",
        version: before.version + 1,
        createdBy: user.id,
      },
      tx
    );

    await AuditService.log(tx, {
      organizationId,
      actorUserId: user.id,
      action: "PRICING_RULE_CHANGED",
      entityType: "PRICING_RULE",
      entityId: after.id,
      metadata: { before, closed, after },
      ipAddress: context?.ip,
    });
    return after;
  });
};

export const deactivate = async (
  user: AuthUser,
  id: string,
  context?: PricingAuditContext
): Promise<PricingRule> => {
  const organizationId = requireOrganizationId(user);
  return await db.transaction(async (tx) => {
    const before = await repo.findById(organizationId, id, tx, true);
    if (!before) throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    await assertLotAccess(user, before.lotId, tx);
    if (!(await repo.lockLot(before.lotId, organizationId, tx))) {
      throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    }
    if (before.status !== "ACTIVE") {
      throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);
    }
    if (await repo.hasBeenUsed(id, tx)) {
      throw new AppError(ERROR_CODES.PRICING_RULE_USED);
    }
    const now = new Date();
    const effectiveTo =
      before.effectiveTo ??
      (before.effectiveFrom < now
        ? now
        : new Date(before.effectiveFrom.getTime() + 1));
    const after = await repo.deactivate(id, effectiveTo, tx);
    if (!after) throw new AppError(ERROR_CODES.PRICING_RULE_NOT_FOUND);

    await AuditService.log(tx, {
      organizationId,
      actorUserId: user.id,
      action: "PRICING_RULE_DEACTIVATED",
      entityType: "PRICING_RULE",
      entityId: id,
      metadata: { before, after },
      ipAddress: context?.ip,
    });
    return after;
  });
};

export const calculateForSession = async (
  tx: Tx,
  input: CalculateForSessionInput
): Promise<FeeCalculation> => {
  const rule = await resolveRule(
    tx,
    input.organizationId,
    input.lotId,
    input.vehicleType,
    input.entryTime,
    true
  );
  const fee = calculateFee(rule, input.entryTime, input.exitTime);
  await repo.markUsed(rule.id, tx);
  return fee;
};

export const preview = async (
  user: AuthUser,
  lotId: string,
  input: PreviewPricingInput
): Promise<FeeCalculation> => {
  await assertLotAccess(user, lotId);
  const organizationId = requireOrganizationId(user);
  return await db.transaction(async (tx) => {
    const rule = await resolveRule(
      tx,
      organizationId,
      lotId,
      input.vehicleType,
      input.entryTime
    );
    return calculateFee(rule, input.entryTime, input.exitTime);
  });
};
