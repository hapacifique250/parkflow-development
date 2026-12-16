import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { organizations } from "./organization.schema";
import { parkingSessions } from "./parking-session.schema";
import { users } from "./user.schema";

export const PAYMENT_STATUSES = [
  "PENDING",
  "SUCCESSFUL",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUSES);

export const PAYMENT_PROVIDERS = ["MTN_MOMO"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export const paymentProviderEnum = pgEnum("payment_provider", PAYMENT_PROVIDERS);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    parkingSessionId: uuid("parking_session_id")
      .notNull()
      .references(() => parkingSessions.id, { onDelete: "restrict" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    amount: integer("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("RWF"),
    provider: paymentProviderEnum("provider").notNull().default("MTN_MOMO"),
    providerReference: varchar("provider_reference", { length: 100 }).notNull(),
    externalTransactionId: varchar("external_transaction_id", { length: 100 }),
    phoneNumber: varchar("phone_number", { length: 20 }).notNull(),
    status: paymentStatusEnum("status").notNull().default("PENDING"),
    failureReason: varchar("failure_reason", { length: 500 }),
    rawResponse: jsonb("raw_response").$type<Record<string, unknown>>(),
    initiatedAt: timestamp("initiated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("payments_provider_reference_idx").on(t.providerReference),
    index("payments_organization_id_idx").on(t.organizationId),
    index("payments_parking_session_id_idx").on(t.parkingSessionId),
    index("payments_user_id_idx").on(t.userId),
    index("payments_status_idx").on(t.status),
    check("payments_amount_positive", sql`${t.amount} > 0`),
  ]
);

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;

export const paymentReceipts = pgTable(
  "payment_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    parkingSessionId: uuid("parking_session_id")
      .notNull()
      .references(() => parkingSessions.id, { onDelete: "restrict" }),
    receiptNumber: varchar("receipt_number", { length: 50 }).notNull(),
    amount: integer("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("RWF"),
    provider: paymentProviderEnum("provider").notNull().default("MTN_MOMO"),
    payerPhone: varchar("payer_phone", { length: 20 }).notNull(),
    maskedPhone: varchar("masked_phone", { length: 20 }).notNull(),
    transactionReference: varchar("transaction_reference", { length: 100 }).notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_receipts_receipt_number_idx").on(t.receiptNumber),
    uniqueIndex("payment_receipts_payment_id_idx").on(t.paymentId),
    index("payment_receipts_session_id_idx").on(t.parkingSessionId),
    index("payment_receipts_organization_id_idx").on(t.organizationId),
  ]
);

export type PaymentReceipt = typeof paymentReceipts.$inferSelect;
export type NewPaymentReceipt = typeof paymentReceipts.$inferInsert;
