import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { PricingRule } from "@/db/schemas/pricing-rule.schema.js";

export interface PricingRuleSnapshot {
  ruleId: string;
  version: number;
  vehicleType: PricingRule["vehicleType"];
  gracePeriodMinutes: number;
  firstBlockMinutes: number;
  firstBlockPrice: number;
  additionalBlockMinutes: number;
  additionalBlockPrice: number;
  dailyMaxPrice: number | null;
  currency: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface FeePeriodBreakdown {
  period: number;
  durationMinutes: number;
  blocks: number;
  uncappedAmount: number;
  amount: number;
  capped: boolean;
}

export interface FeeCalculation {
  durationMinutes: number;
  billableMinutes: number;
  blocks: number;
  amount: number;
  breakdown: FeePeriodBreakdown[];
  capped: boolean;
  pricingSnapshot: PricingRuleSnapshot;
}

export const calculateFee = (
  rule: PricingRule,
  entryTime: Date,
  exitTime: Date
): FeeCalculation => {
  const elapsedMilliseconds = exitTime.getTime() - entryTime.getTime();
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds < 0) {
    throw new AppError(ERROR_CODES.INVALID_PRICING_DURATION);
  }

  const durationMinutes = Math.ceil(elapsedMilliseconds / 60_000);
  const pricingSnapshot: PricingRuleSnapshot = {
    ruleId: rule.id,
    version: rule.version,
    vehicleType: rule.vehicleType,
    gracePeriodMinutes: rule.gracePeriodMinutes,
    firstBlockMinutes: rule.firstBlockMinutes,
    firstBlockPrice: rule.firstBlockPrice,
    additionalBlockMinutes: rule.additionalBlockMinutes,
    additionalBlockPrice: rule.additionalBlockPrice,
    dailyMaxPrice: rule.dailyMaxPrice,
    currency: rule.currency,
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo,
  };

  if (durationMinutes <= rule.gracePeriodMinutes || durationMinutes === 0) {
    return {
      durationMinutes,
      billableMinutes: 0,
      blocks: 0,
      amount: 0,
      breakdown: [],
      capped: false,
      pricingSnapshot,
    };
  }

  // Each rolling 24-hour stay period is priced independently, starts with a first block,
  // rounds additional started blocks upward, and is capped separately (including the remainder).
  const breakdown: FeePeriodBreakdown[] = [];
  let blocks = 0;
  let amount = 0;
  let capped = false;
  const periodCount = Math.ceil(durationMinutes / 1440);

  for (let period = 0; period < periodCount; period += 1) {
    const periodMinutes = Math.min(1440, durationMinutes - period * 1440);
    const additionalBlocks =
      periodMinutes <= rule.firstBlockMinutes
        ? 0
        : Math.ceil(
            (periodMinutes - rule.firstBlockMinutes) /
              rule.additionalBlockMinutes
          );
    const periodBlocks = 1 + additionalBlocks;
    const uncappedAmount =
      rule.firstBlockPrice + additionalBlocks * rule.additionalBlockPrice;
    const periodCapped =
      rule.dailyMaxPrice !== null && uncappedAmount > rule.dailyMaxPrice;
    const periodAmount =
      rule.dailyMaxPrice === null
        ? uncappedAmount
        : Math.min(uncappedAmount, rule.dailyMaxPrice);

    breakdown.push({
      period: period + 1,
      durationMinutes: periodMinutes,
      blocks: periodBlocks,
      uncappedAmount,
      amount: periodAmount,
      capped: periodCapped,
    });
    blocks += periodBlocks;
    amount += periodAmount;
    capped ||= periodCapped;
  }

  return {
    durationMinutes,
    billableMinutes: durationMinutes,
    blocks,
    amount,
    breakdown,
    capped,
    pricingSnapshot,
  };
};
