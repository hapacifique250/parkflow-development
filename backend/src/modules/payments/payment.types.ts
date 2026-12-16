import { z } from "zod";
import type { PaymentStatus, PaymentProvider } from "@/db/schemas/payment.schema.js";

export const InitiatePaymentSchema = z.object({
  parkingSessionId: z.string().uuid("Invalid parkingSessionId: must be a valid UUID"),
  phoneNumber: z.string().min(8, "Phone number is required"),
  payerMessage: z.string().max(100).optional(),
});

export type InitiatePaymentInput = z.infer<typeof InitiatePaymentSchema>;

export const PaymentIdParamSchema = z.object({
  paymentId: z.string().uuid("Invalid paymentId: must be a valid UUID"),
});

export type PaymentIdParam = z.infer<typeof PaymentIdParamSchema>;

export const MyPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  status: z
    .enum(["PENDING", "SUCCESSFUL", "FAILED", "CANCELLED", "EXPIRED"])
    .optional(),
});

export type MyPaymentsQuery = z.infer<typeof MyPaymentsQuerySchema>;

export const MomoWebhookSchema = z
  .object({
    financialTransactionId: z.string().optional(),
    externalId: z.string().optional(),
    amount: z.string().optional(),
    currency: z.string().optional(),
    payer: z
      .object({
        partyIdType: z.string().optional(),
        partyId: z.string().optional(),
      })
      .optional(),
    status: z.enum(["SUCCESSFUL", "FAILED", "PENDING"]).optional(),
    reason: z
      .object({
        code: z.string().optional(),
        message: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

export type MomoWebhookPayload = z.infer<typeof MomoWebhookSchema>;

export interface PaymentView {
  id: string;
  organizationId: string;
  parkingSessionId: string;
  userId: string | null;
  amount: number;
  currency: string;
  provider: PaymentProvider;
  providerReference: string;
  externalTransactionId: string | null;
  phoneNumber: string;
  maskedPhone: string;
  status: PaymentStatus;
  failureReason: string | null;
  initiatedAt: Date;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReceiptView {
  id: string;
  organizationId: string;
  paymentId: string;
  parkingSessionId: string;
  receiptNumber: string;
  amount: number;
  currency: string;
  provider: PaymentProvider;
  payerPhone: string;
  maskedPhone: string;
  transactionReference: string;
  issuedAt: Date;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
