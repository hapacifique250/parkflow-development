import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index.js";
import {
  payments,
  paymentReceipts,
  type Payment,
  type NewPayment,
  type PaymentReceipt,
  type NewPaymentReceipt,
  type PaymentStatus,
} from "@/db/schemas/payment.schema.js";
import type { Tx } from "@/types/db.t.js";

export const createPayment = async (
  values: NewPayment,
  txOrDb: Tx = db
): Promise<Payment> => {
  const [created] = await txOrDb.insert(payments).values(values).returning();
  return created;
};

export const findById = async (
  id: string,
  organizationId?: string,
  txOrDb: Tx = db
): Promise<Payment | null> => {
  const conditions = [eq(payments.id, id)];
  if (organizationId) {
    conditions.push(eq(payments.organizationId, organizationId));
  }
  const [record] = await txOrDb
    .select()
    .from(payments)
    .where(and(...conditions))
    .limit(1);
  return record ?? null;
};

export const findByIdForUpdate = async (
  id: string,
  organizationId?: string,
  tx: Tx = db
): Promise<Payment | null> => {
  const conditions = [eq(payments.id, id)];
  if (organizationId) {
    conditions.push(eq(payments.organizationId, organizationId));
  }
  const [record] = await tx
    .select()
    .from(payments)
    .where(and(...conditions))
    .for("update")
    .limit(1);
  return record ?? null;
};

export const findByProviderReference = async (
  reference: string,
  txOrDb: Tx = db
): Promise<Payment | null> => {
  const [record] = await txOrDb
    .select()
    .from(payments)
    .where(eq(payments.providerReference, reference))
    .limit(1);
  return record ?? null;
};

export const findByProviderReferenceForUpdate = async (
  reference: string,
  tx: Tx = db
): Promise<Payment | null> => {
  const [record] = await tx
    .select()
    .from(payments)
    .where(eq(payments.providerReference, reference))
    .for("update")
    .limit(1);
  return record ?? null;
};

export const findPendingBySessionId = async (
  sessionId: string,
  txOrDb: Tx = db
): Promise<Payment | null> => {
  const [record] = await txOrDb
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.parkingSessionId, sessionId),
        eq(payments.status, "PENDING")
      )
    )
    .limit(1);
  return record ?? null;
};

export const updatePayment = async (
  id: string,
  values: Partial<NewPayment>,
  txOrDb: Tx = db
): Promise<Payment | null> => {
  const [updated] = await txOrDb
    .update(payments)
    .set({
      ...values,
      updatedAt: new Date(),
    })
    .where(eq(payments.id, id))
    .returning();
  return updated ?? null;
};

export const createReceipt = async (
  values: NewPaymentReceipt,
  txOrDb: Tx = db
): Promise<PaymentReceipt> => {
  const [receipt] = await txOrDb
    .insert(paymentReceipts)
    .values(values)
    .returning();
  return receipt;
};

export const findReceiptByPaymentId = async (
  paymentId: string,
  organizationId?: string,
  txOrDb: Tx = db
): Promise<PaymentReceipt | null> => {
  const conditions = [eq(paymentReceipts.paymentId, paymentId)];
  if (organizationId) {
    conditions.push(eq(paymentReceipts.organizationId, organizationId));
  }
  const [receipt] = await txOrDb
    .select()
    .from(paymentReceipts)
    .where(and(...conditions))
    .limit(1);
  return receipt ?? null;
};

export const findReceiptByNumber = async (
  receiptNumber: string,
  organizationId?: string,
  txOrDb: Tx = db
): Promise<PaymentReceipt | null> => {
  const conditions = [eq(paymentReceipts.receiptNumber, receiptNumber)];
  if (organizationId) {
    conditions.push(eq(paymentReceipts.organizationId, organizationId));
  }
  const [receipt] = await txOrDb
    .select()
    .from(paymentReceipts)
    .where(and(...conditions))
    .limit(1);
  return receipt ?? null;
};

export const listPaymentsByUser = async (
  userId: string,
  organizationId: string,
  filters: { page: number; pageSize: number; status?: PaymentStatus },
  txOrDb: Tx = db
): Promise<{ data: Payment[]; total: number }> => {
  const conditions = [
    eq(payments.userId, userId),
    eq(payments.organizationId, organizationId),
  ];
  if (filters.status) {
    conditions.push(eq(payments.status, filters.status));
  }

  const offset = (filters.page - 1) * filters.pageSize;

  const [totalRes] = await txOrDb
    .select({ count: sql<number>`count(*)::int` })
    .from(payments)
    .where(and(...conditions));

  const data = await txOrDb
    .select()
    .from(payments)
    .where(and(...conditions))
    .orderBy(desc(payments.createdAt))
    .limit(filters.pageSize)
    .offset(offset);

  return {
    data,
    total: totalRes?.count ?? 0,
  };
};

export const listPaymentsBySession = async (
  sessionId: string,
  organizationId: string,
  txOrDb: Tx = db
): Promise<Payment[]> => {
  return await txOrDb
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.parkingSessionId, sessionId),
        eq(payments.organizationId, organizationId)
      )
    )
    .orderBy(desc(payments.createdAt));
};
