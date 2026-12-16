import { z } from "zod";
import {
  PRICING_VEHICLE_TYPES,
  type PricingRule,
} from "@/db/schemas/pricing-rule.schema.js";

const ruleFields = {
  vehicleType: z.enum(PRICING_VEHICLE_TYPES),
  gracePeriodMinutes: z.number().int().min(0).default(0),
  firstBlockMinutes: z.number().int().positive(),
  firstBlockPrice: z.number().int().nonnegative(),
  additionalBlockMinutes: z.number().int().positive(),
  additionalBlockPrice: z.number().int().nonnegative(),
  dailyMaxPrice: z.number().int().nonnegative().nullable().optional(),
};

export const LotIdParamSchema = z.object({ lotId: z.string().uuid() }).strict();
export const PricingRuleIdParamSchema = z.object({ id: z.string().uuid() }).strict();

export const ListPricingRulesQuerySchema = z
  .object({
    vehicleType: z.enum(PRICING_VEHICLE_TYPES).optional(),
    active: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  })
  .strict();

export const CurrentPricingQuerySchema = z
  .object({
    vehicleType: z.enum(["CAR", "MOTORCYCLE", "TRUCK"]),
  })
  .strict();

export const CreatePricingRuleSchema = z
  .object({
    ...ruleFields,
    effectiveFrom: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  })
  .strict()
  .refine(
    (value) =>
      value.dailyMaxPrice === undefined ||
      value.dailyMaxPrice === null ||
      value.dailyMaxPrice >= value.firstBlockPrice,
    { message: "Daily maximum must be at least the first block price" }
  );

export const ReplacePricingRuleSchema = CreatePricingRuleSchema;

export const PreviewPricingSchema = z
  .object({
    vehicleType: z.enum(["CAR", "MOTORCYCLE", "TRUCK"]),
    entryTime: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
    exitTime: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  })
  .strict();

export type CreatePricingRuleInput = z.infer<typeof CreatePricingRuleSchema>;
export type ReplacePricingRuleInput = z.infer<typeof ReplacePricingRuleSchema>;
export type ListPricingRulesQuery = z.infer<typeof ListPricingRulesQuerySchema>;
export type CurrentPricingQuery = z.infer<typeof CurrentPricingQuerySchema>;
export type PreviewPricingInput = z.infer<typeof PreviewPricingSchema>;
export type PricingRuleRecord = PricingRule;

export interface PricingAuditContext {
  ip?: string;
}
