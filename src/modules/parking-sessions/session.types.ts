import { z } from "zod";
import { SESSION_STATUSES, type SessionStatus } from "@/db/schemas/parking-session.schema.js";
import type { VehicleType } from "@/db/schemas/vehicle.schema.js";
import type {
  FeePeriodBreakdown,
  PricingRuleSnapshot,
} from "@/modules/pricing-rules/pricing.utils.js";

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------

const reason = z
  .string()
  .trim()
  .min(5, "A reason of at least 5 characters is required")
  .max(500, "Reason cannot exceed 500 characters");

export const SessionIdParamSchema = z.object({
  id: z.string({ error: (issue) => issue.input === undefined ? "sessionId is required" : "Invalid session ID format" })
    .min(1, "sessionId is required")
    .uuid("Invalid session ID format"),
}).strict();

export const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency-Key must be at least 8 characters")
  .max(128, "Idempotency-Key cannot exceed 128 characters")
  .regex(/^[A-Za-z0-9._:-]+$/, "Idempotency-Key may only contain letters, digits and . _ : -");

export const CreateEntrySchema = z
  .object({
    lotId: z.string({ error: (issue) => issue.input === undefined ? "lotId is required" : "Invalid parking lot ID format" })
      .min(1, "lotId is required").uuid("Invalid parking lot ID format"),
    slotId: z.string({ error: (issue) => issue.input === undefined ? "slotId is required" : "Invalid parking slot ID format" })
      .min(1, "slotId is required").uuid("Invalid parking slot ID format"),
    plateNumber: z.string().trim().min(1, "Plate number is required").max(40),
    vehicleType: z.enum(["CAR", "MOTORCYCLE", "TRUCK"]),
    // Optional owner details. They fill EMPTY fields on the vehicle record only; they never
    // overwrite owner details that are already stored.
    ownerName: z.preprocess((value) => value === "" ? undefined : value, z.string().trim().min(1).max(160).optional()),
    ownerPhone: z.preprocess((value) => value === "" ? undefined : value, z.string().trim().min(1).max(30).optional()),
  })
  .strict();

export const CheckoutSchema = z.object({}).strict();

export const ReasonBodySchema = z.object({ reason }).strict();

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const ListActiveQuerySchema = z
  .object({
    lotId: z.string().uuid("Invalid parking lot ID format").optional(),
    ...pagination,
  })
  .strict();

const isoDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const SearchSessionsQuerySchema = z
  .object({
    ticket: z.string().trim().min(1).max(40).optional(),
    plate: z.string().trim().min(1).max(40).optional(),
    phone: z.string().trim().min(1).max(30).optional(),
    slotNumber: z.string().trim().min(1).max(60).optional(),
    lotId: z.string().uuid("Invalid parking lot ID format").optional(),
    status: z.enum(SESSION_STATUSES).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    ...pagination,
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "`from` must not be later than `to`",
  });

export type CreateEntryInput = z.infer<typeof CreateEntrySchema> & { idempotencyKey?: string };
export type CheckoutInput = z.infer<typeof CheckoutSchema>;
export type ReasonBody = z.infer<typeof ReasonBodySchema>;
export type ListActiveQuery = z.infer<typeof ListActiveQuerySchema>;
export type SearchSessionsQuery = z.infer<typeof SearchSessionsQuerySchema>;

// ---------------------------------------------------------------------------
// Stored / response shapes
// ---------------------------------------------------------------------------

/** JSON-safe fee calculation persisted in parking_sessions.pricing_snapshot. */
export interface StoredPricing {
  rule: Omit<PricingRuleSnapshot, "effectiveFrom" | "effectiveTo"> & {
    effectiveFrom: string;
    effectiveTo: string | null;
  };
  durationMinutes: number;
  billableMinutes: number;
  blocks: number;
  amount: number;
  capped: boolean;
  breakdown: FeePeriodBreakdown[];
}

export type PhotoView =
  | { id: string; url: string; expiresAt: Date; width: number; height: number; byteSize: number; capturedAt: Date }
  | { id: string; deleted: true };

export interface SessionView {
  id: string;
  ticketNumber: string;
  status: SessionStatus;
  entryTime: Date;
  exitTime: Date | null;
  /** Minutes parked so far (open session) or total minutes (after checkout). */
  elapsedMinutes: number;
  durationMinutes: number | null;
  amountDue: number | null;
  currency: string | null;
  entryPhoto: PhotoView | null;
  exitPhoto: PhotoView | null;
  pricingRuleId: string | null;
  closeReason: string | null;
  createdBy: string;
  closedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  lot: { id: string; name: string };
  slot: { id: string; slotNumber: string };
  vehicle: {
    id: string;
    plateNumber: string;
    plateNumberNormalized: string;
    vehicleType: VehicleType;
    ownerName: string | null;
    ownerPhone: string | null;
  };
}

export type SessionListView = Omit<SessionView, "entryPhoto" | "exitPhoto"> & {
  hasEntryPhoto: boolean;
  hasExitPhoto: boolean;
};

export interface CheckoutSummary {
  ticketNumber: string;
  plateNumber: string;
  entryTime: Date;
  exitTime: Date | null;
  durationMinutes: number | null;
  amountDue: number;
  currency: string | null;
  capped: boolean;
  breakdown: FeePeriodBreakdown[];
  /** False when the fee is zero (e.g. within the grace period): the session closes automatically. */
  requiresPayment: boolean;
}

export interface EntryResult {
  session: SessionView;
  /** True when an Idempotency-Key replay returned the session created by the original request. */
  replayed: boolean;
  /** The vehicle record that is linked to the session. */
  vehicle: SessionView["vehicle"];
  /** True when this entry created the vehicle record (first visit for this plate in the organization). */
  isNewVehicle: boolean;
  /** The vehicle was already known with a different type; the stored type was kept and used. */
  vehicleTypeMismatch: boolean;
  /** Payload to encode in the ticket QR: an opaque lookup link, no secrets. */
  qrPayload: string;
}

export interface CheckoutResult {
  session: SessionView;
  summary: CheckoutSummary;
  replayed: boolean;
  autoCompleted: boolean;
}

export interface SessionListResult {
  sessions: SessionListView[];
  page: number;
  pageSize: number;
  total: number;
}

export interface SessionAuditContext {
  ip?: string;
  userAgent?: string;
}
