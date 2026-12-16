import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { SessionStatus } from "@/db/schemas/parking-session.schema.js";
import type { SlotVehicleType } from "@/db/schemas/slot.schema.js";
import type { VehicleType } from "@/db/schemas/vehicle.schema.js";
import type { FeeCalculation } from "@/modules/pricing-rules/pricing.utils.js";
import type { StoredPricing } from "./session.types.js";

/**
 * Pure helpers (no DB, no config) so they can be unit-tested without environment setup.
 */

// ---------------------------------------------------------------------------
// Session state machine (single source of truth, matches the blueprint)
// ---------------------------------------------------------------------------

export const SESSION_TRANSITIONS = {
  ACTIVE: ["EXIT_PENDING", "CANCELLED"],
  EXIT_PENDING: ["PAYMENT_PENDING", "COMPLETED", "DISPUTED"],
  PAYMENT_PENDING: ["COMPLETED", "PAYMENT_FAILED"],
  PAYMENT_FAILED: ["PAYMENT_PENDING", "COMPLETED"],
  DISPUTED: ["EXIT_PENDING", "COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
} as const satisfies Record<SessionStatus, readonly SessionStatus[]>;

export const canTransition = (from: SessionStatus, to: SessionStatus): boolean =>
  (SESSION_TRANSITIONS[from] as readonly SessionStatus[]).includes(to);

export const assertTransition = (from: SessionStatus, to: SessionStatus): void => {
  if (!canTransition(from, to)) {
    throw new AppError(
      ERROR_CODES.INVALID_SESSION_TRANSITION,
      `Cannot change a session from ${from} to ${to}.`
    );
  }
};

/**
 * Statuses from which a manager may force-complete a session (payment exception).
 * PAYMENT_PENDING is deliberately excluded: a mobile-money request is in flight and may still
 * succeed, so it must be resolved through the payment flow first.
 */
export const MANUAL_COMPLETION_STATUSES: readonly SessionStatus[] = [
  "EXIT_PENDING",
  "PAYMENT_FAILED",
  "DISPUTED",
];

// ---------------------------------------------------------------------------
// Ticket numbers
// ---------------------------------------------------------------------------

/** Lots have no timezone column yet, so ticket dates roll over at local midnight in Kigali. */
export const TICKET_TIME_ZONE = "Africa/Kigali";

/** Returns the local calendar date as YYYY-MM-DD in the given timezone. */
export const getTicketDate = (now: Date, timeZone: string = TICKET_TIME_ZONE): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

/** PKG-YYYYMMDD-000145 */
export const formatTicketNumber = (ticketDate: string, sequence: number): string =>
  `PKG-${ticketDate.replace(/-/g, "")}-${String(sequence).padStart(6, "0")}`;

// ---------------------------------------------------------------------------
// Vehicle / slot compatibility
// ---------------------------------------------------------------------------

export const isSlotCompatible = (
  slotType: SlotVehicleType,
  vehicleType: VehicleType
): boolean => slotType === "ANY" || slotType === vehicleType;

export type PricedVehicleType = "CAR" | "MOTORCYCLE" | "TRUCK";

/**
 * The pricing engine resolves rules for CAR / MOTORCYCLE / TRUCK only. A vehicle registered as
 * OTHER can't be priced yet, so it is refused at entry rather than getting stuck at checkout.
 */
export const toPricingVehicleType = (vehicleType: VehicleType): PricedVehicleType => {
  if (vehicleType === "OTHER") {
    throw new AppError(ERROR_CODES.VEHICLE_TYPE_NOT_SUPPORTED);
  }
  return vehicleType;
};

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/** Whole minutes between entry and `until` (the exit time, or "now" for open sessions). */
export const elapsedMinutes = (entryTime: Date, until: Date): number =>
  Math.max(0, Math.floor((until.getTime() - entryTime.getTime()) / 60_000));

// ---------------------------------------------------------------------------
// Pricing snapshot (stored as JSON on the session)
// ---------------------------------------------------------------------------

export const toStoredPricing = (fee: FeeCalculation): StoredPricing => ({
  rule: {
    ...fee.pricingSnapshot,
    effectiveFrom: fee.pricingSnapshot.effectiveFrom.toISOString(),
    effectiveTo: fee.pricingSnapshot.effectiveTo
      ? fee.pricingSnapshot.effectiveTo.toISOString()
      : null,
  },
  durationMinutes: fee.durationMinutes,
  billableMinutes: fee.billableMinutes,
  blocks: fee.blocks,
  amount: fee.amount,
  capped: fee.capped,
  breakdown: fee.breakdown,
});

// ---------------------------------------------------------------------------
// Postgres error helpers
// ---------------------------------------------------------------------------

export interface PgErrorLike {
  code?: string;
  constraint?: string;
}

/** Drizzle may wrap the driver error in `cause`; accept both shapes. */
export const getPgError = (err: unknown): PgErrorLike | null => {
  if (typeof err !== "object" || err === null) return null;
  const direct = err as PgErrorLike & { cause?: unknown };
  if (typeof direct.code === "string") return direct;
  const cause = direct.cause;
  if (typeof cause === "object" && cause !== null) {
    const nested = cause as PgErrorLike;
    if (typeof nested.code === "string") return nested;
  }
  return null;
};
