import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db/index.js";
import { organizations } from "@/db/schemas/organization.schema.js";
import { parkingLots } from "@/db/schemas/lot.schema.js";
import {
  pricingRules,
  pricingRuleUsage,
  type NewPricingRule,
  type PricingVehicleType,
} from "@/db/schemas/pricing-rule.schema.js";
import type { Tx } from "@/types/db.t.js";

export const lockLot = async (
  lotId: string,
  organizationId: string,
  tx: Tx
): Promise<boolean> => {
  const [lot] = await tx
    .select({ id: parkingLots.id })
    .from(parkingLots)
    .where(and(eq(parkingLots.id, lotId), eq(parkingLots.organizationId, organizationId)))
    .for("update")
    .limit(1);
  return Boolean(lot);
};

export const getOrganizationCurrency = async (
  organizationId: string,
  tx?: Tx
): Promise<string | null> => {
  const dbInstance = tx || db;
  const [organization] = await dbInstance
    .select({ currency: organizations.currency })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return organization?.currency ?? null;
};

export const listByLot = async (
  organizationId: string,
  lotId: string,
  filters: { vehicleType?: PricingVehicleType; active?: boolean },
  tx?: Tx
) => {
  const dbInstance = tx || db;
  const conditions = [
    eq(pricingRules.organizationId, organizationId),
    eq(pricingRules.lotId, lotId),
  ];
  if (filters.vehicleType) {
    conditions.push(eq(pricingRules.vehicleType, filters.vehicleType));
  }
  if (filters.active === true) {
    const now = new Date();
    conditions.push(eq(pricingRules.status, "ACTIVE"));
    conditions.push(lte(pricingRules.effectiveFrom, now));
    conditions.push(or(isNull(pricingRules.effectiveTo), gt(pricingRules.effectiveTo, now))!);
  } else if (filters.active === false) {
    const now = new Date();
    conditions.push(
      or(
        ne(pricingRules.status, "ACTIVE"),
        gt(pricingRules.effectiveFrom, now),
        and(sql`${pricingRules.effectiveTo} IS NOT NULL`, lte(pricingRules.effectiveTo, now))!
      )!
    );
  }
  return await dbInstance
    .select()
    .from(pricingRules)
    .where(and(...conditions))
    .orderBy(asc(pricingRules.vehicleType), desc(pricingRules.effectiveFrom));
};

export const findById = async (
  organizationId: string,
  id: string,
  tx?: Tx,
  lock = false
) => {
  const dbInstance = tx || db;
  const query = dbInstance
    .select()
    .from(pricingRules)
    .where(and(eq(pricingRules.organizationId, organizationId), eq(pricingRules.id, id)))
    .limit(1);
  const [rule] = lock ? await query.for("update") : await query;
  return rule ?? null;
};

export const findOverlapping = async (
  lotId: string,
  vehicleType: PricingVehicleType,
  effectiveFrom: Date,
  effectiveTo: Date | null,
  exceptId?: string,
  tx?: Tx
) => {
  const dbInstance = tx || db;
  const conditions = [
    eq(pricingRules.lotId, lotId),
    eq(pricingRules.vehicleType, vehicleType),
    eq(pricingRules.status, "ACTIVE"),
    sql`${pricingRules.effectiveFrom} < COALESCE(${effectiveTo}, 'infinity'::timestamptz)`,
    or(isNull(pricingRules.effectiveTo), gt(pricingRules.effectiveTo, effectiveFrom))!,
  ];
  if (exceptId) conditions.push(ne(pricingRules.id, exceptId));
  const [rule] = await dbInstance
    .select()
    .from(pricingRules)
    .where(and(...conditions))
    .limit(1);
  return rule ?? null;
};

export const create = async (data: NewPricingRule, tx: Tx) => {
  const [rule] = await tx.insert(pricingRules).values(data).returning();
  return rule;
};

export const closeWindow = async (id: string, effectiveTo: Date, tx: Tx) => {
  const [rule] = await tx
    .update(pricingRules)
    .set({ effectiveTo })
    .where(eq(pricingRules.id, id))
    .returning();
  return rule ?? null;
};

export const deactivate = async (id: string, effectiveTo: Date, tx: Tx) => {
  const [rule] = await tx
    .update(pricingRules)
    .set({ status: "INACTIVE", effectiveTo })
    .where(eq(pricingRules.id, id))
    .returning();
  return rule ?? null;
};

export const resolveForTime = async (
  organizationId: string,
  lotId: string,
  vehicleType: Exclude<PricingVehicleType, "ANY">,
  at: Date,
  tx: Tx,
  lock = false
) => {
  const applicableTypes: PricingVehicleType[] = [vehicleType, "ANY"];
  const query = tx
    .select()
    .from(pricingRules)
    .innerJoin(parkingLots, eq(pricingRules.lotId, parkingLots.id))
    .where(
      and(
        eq(pricingRules.organizationId, organizationId),
        eq(parkingLots.organizationId, organizationId),
        eq(pricingRules.lotId, lotId),
        inArray(pricingRules.vehicleType, applicableTypes),
        eq(pricingRules.status, "ACTIVE"),
        lte(pricingRules.effectiveFrom, at),
        or(isNull(pricingRules.effectiveTo), gt(pricingRules.effectiveTo, at))
      )
    )
    .orderBy(
      sql`CASE WHEN ${pricingRules.vehicleType} = ${vehicleType} THEN 0 ELSE 1 END`,
      desc(pricingRules.effectiveFrom)
    )
    .limit(1);
  const rows = lock
    ? await query.for("update", { of: pricingRules })
    : await query;
  return rows[0]?.pricing_rules ?? null;
};

export const markUsed = async (pricingRuleId: string, tx: Tx): Promise<void> => {
  await tx
    .insert(pricingRuleUsage)
    .values({ pricingRuleId })
    .onConflictDoNothing();
};

export const hasBeenUsed = async (
  pricingRuleId: string,
  tx: Tx
): Promise<boolean> => {
  const [usage] = await tx
    .select({ pricingRuleId: pricingRuleUsage.pricingRuleId })
    .from(pricingRuleUsage)
    .where(eq(pricingRuleUsage.pricingRuleId, pricingRuleId))
    .limit(1);
  return Boolean(usage);
};
