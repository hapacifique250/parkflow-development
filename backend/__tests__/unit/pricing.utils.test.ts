import { describe, expect, it } from "@jest/globals";
import type { PricingRule } from "@/db/schemas/pricing-rule.schema.js";
import { calculateFee } from "@/modules/pricing-rules/pricing.utils.js";

const rule: PricingRule = {
  id: "00000000-0000-4000-8000-000000000001",
  organizationId: "00000000-0000-4000-8000-000000000002",
  lotId: "00000000-0000-4000-8000-000000000003",
  vehicleType: "CAR",
  gracePeriodMinutes: 10,
  firstBlockMinutes: 60,
  firstBlockPrice: 1000,
  additionalBlockMinutes: 60,
  additionalBlockPrice: 500,
  dailyMaxPrice: 2000,
  currency: "RWF",
  effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
  effectiveTo: null,
  status: "ACTIVE",
  version: 1,
  createdBy: "00000000-0000-4000-8000-000000000004",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

const calculateForMinutes = (minutes: number) =>
  calculateFee(
    rule,
    new Date("2026-01-01T00:00:00.000Z"),
    new Date(Date.parse("2026-01-01T00:00:00.000Z") + minutes * 60_000)
  );

describe("calculateFee", () => {
  it("returns zero at the grace limit", () => {
    expect(calculateForMinutes(10)).toMatchObject({
      durationMinutes: 10,
      billableMinutes: 0,
      blocks: 0,
      amount: 0,
      capped: false,
    });
  });

  it("charges the first block one minute over grace", () => {
    expect(calculateForMinutes(11)).toMatchObject({
      durationMinutes: 11,
      billableMinutes: 11,
      blocks: 1,
      amount: 1000,
    });
  });

  it("charges exactly one first block without adding another", () => {
    expect(calculateForMinutes(60)).toMatchObject({
      blocks: 1,
      amount: 1000,
      breakdown: [{ blocks: 1, amount: 1000, capped: false }],
    });
  });

  it("rounds one minute into the next block upward", () => {
    expect(calculateForMinutes(61)).toMatchObject({
      blocks: 2,
      amount: 1500,
    });
  });

  it("counts many started blocks and applies the single-day cap", () => {
    expect(calculateForMinutes(300)).toMatchObject({
      blocks: 5,
      amount: 2000,
      capped: true,
      breakdown: [
        {
          durationMinutes: 300,
          blocks: 5,
          uncappedAmount: 3000,
          amount: 2000,
          capped: true,
        },
      ],
    });
  });

  it("caps each full 24-hour period and caps the remaining period independently", () => {
    const fee = calculateForMinutes(3000);
    expect(fee.durationMinutes).toBe(3000);
    expect(fee.blocks).toBe(50);
    expect(fee.amount).toBe(5500);
    expect(fee.capped).toBe(true);
    expect(fee.breakdown.map((period) => period.amount)).toEqual([2000, 2000, 1500]);
  });

  it("accepts zero duration and returns zero", () => {
    expect(calculateForMinutes(0)).toMatchObject({
      durationMinutes: 0,
      billableMinutes: 0,
      blocks: 0,
      amount: 0,
    });
  });

  it("rejects an exit time before entry", () => {
    expect(() =>
      calculateFee(
        rule,
        new Date("2026-01-01T00:01:00.000Z"),
        new Date("2026-01-01T00:00:00.000Z")
      )
    ).toThrow();
  });

  it("returns the immutable pricing snapshot used for calculation", () => {
    expect(calculateForMinutes(60).pricingSnapshot).toMatchObject({
      ruleId: rule.id,
      version: rule.version,
      firstBlockPrice: rule.firstBlockPrice,
      currency: rule.currency,
    });
  });
});
