import crypto from "node:crypto";
import { db } from "@/db/index.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { AuditService } from "@/shared/services/audit.service.js";
import { momoClient } from "@/shared/services/momo/momo-client.js";
import type { MomoClient } from "@/shared/services/momo/momo-client.js";
import * as paymentRepo from "./payment.repo.js";
import * as sessionRepo from "@/modules/parking-sessions/session.repo.js";
import * as sessionService from "@/modules/parking-sessions/session.service.js";
import * as lotRepo from "@/modules/lots/lot.repo.js";
import {
  generateReceiptNumber,
  maskPhoneNumber,
  normalizeRwandaPhone,
} from "./payment.utils.js";
import type { AuthUser } from "@/types/auth.t.js";
import type { Payment, PaymentReceipt } from "@/db/schemas/payment.schema.js";
import type {
  InitiatePaymentInput,
  MomoWebhookPayload,
  MyPaymentsQuery,
  PaginatedResult,
  PaymentView,
  ReceiptView,
} from "./payment.types.js";

const notFound = (message = "Payment record not found.") =>
  new AppError(ERROR_CODES.PAYMENT_NOT_FOUND, message);

const requireOrganizationId = (user: AuthUser): string => {
  if (!user.organizationId) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "User is not associated with an organization."
    );
  }
  return user.organizationId;
};

export const toPaymentView = (payment: Payment): PaymentView => ({
  id: payment.id,
  organizationId: payment.organizationId,
  parkingSessionId: payment.parkingSessionId,
  userId: payment.userId,
  amount: payment.amount,
  currency: payment.currency,
  provider: payment.provider,
  providerReference: payment.providerReference,
  externalTransactionId: payment.externalTransactionId,
  phoneNumber: payment.phoneNumber,
  maskedPhone: maskPhoneNumber(payment.phoneNumber),
  status: payment.status,
  failureReason: payment.failureReason,
  initiatedAt: payment.initiatedAt,
  completedAt: payment.completedAt,
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt,
});

export const toReceiptView = (receipt: PaymentReceipt): ReceiptView => ({
  id: receipt.id,
  organizationId: receipt.organizationId,
  paymentId: receipt.paymentId,
  parkingSessionId: receipt.parkingSessionId,
  receiptNumber: receipt.receiptNumber,
  amount: receipt.amount,
  currency: receipt.currency,
  provider: receipt.provider,
  payerPhone: receipt.payerPhone,
  maskedPhone: receipt.maskedPhone,
  transactionReference: receipt.transactionReference,
  issuedAt: receipt.issuedAt,
  metadata: receipt.metadata as Record<string, unknown> | null,
  createdAt: receipt.createdAt,
});

/**
 * Initiates an MTN Mobile Money payment for a checked-out parking session.
 *
 * Rules:
 * - Session must exist, belong to user's organization, and user must have access to its lot.
 * - Session status must be EXIT_PENDING (or PAYMENT_FAILED on retry).
 * - Client cannot specify amount; fee is taken strictly from session.amountDue.
 * - Transitions session to PAYMENT_PENDING.
 * - Dispatches requestToPay to MTN MoMo Collections API.
 */
export const initiatePayment = async (
  user: AuthUser,
  input: InitiatePaymentInput,
  context?: { ipAddress?: string; momoInstance?: MomoClient }
): Promise<PaymentView> => {
  const organizationId = requireOrganizationId(user);
  const normalizedPhone = normalizeRwandaPhone(input.phoneNumber);

  const sessionRow = await sessionRepo.findViewById(
    input.parkingSessionId,
    organizationId
  );
  if (!sessionRow) {
    throw new AppError(
      ERROR_CODES.SESSION_NOT_FOUND,
      "Parking session not found."
    );
  }

  // Staff lot access check
  const accessible = await lotRepo.isLotAccessible(user, sessionRow.session.lotId);
  if (!accessible) {
    throw notFound();
  }

  const { session, lot } = sessionRow;

  // Validate session status
  if (session.status === "COMPLETED") {
    throw new AppError(
      ERROR_CODES.PAYMENT_ALREADY_COMPLETED,
      "This parking session has already been completed."
    );
  }

  if (session.status === "PAYMENT_PENDING") {
    throw new AppError(
      ERROR_CODES.PAYMENT_ALREADY_PENDING,
      "A payment request is already pending for this parking session."
    );
  }

  if (session.status !== "EXIT_PENDING" && session.status !== "PAYMENT_FAILED") {
    throw new AppError(
      ERROR_CODES.SESSION_NOT_PAYABLE,
      `Parking session cannot be paid in status ${session.status}. Please check out the vehicle first.`
    );
  }

  // Validate amount due
  if (!session.amountDue || session.amountDue <= 0) {
    throw new AppError(
      ERROR_CODES.INVALID_PAYMENT_AMOUNT,
      "Session amount due must be greater than zero to initiate payment."
    );
  }

  // Check for any existing pending payment
  const activePending = await paymentRepo.findPendingBySessionId(session.id);
  if (activePending) {
    throw new AppError(
      ERROR_CODES.PAYMENT_ALREADY_PENDING,
      "A payment request is already in progress for this session."
    );
  }

  const providerReference = crypto.randomUUID();

  // Create PENDING payment and transition session to PAYMENT_PENDING in a transaction
  const payment = await db.transaction(async (tx) => {
    // Lock session row
    await sessionRepo.findByIdForUpdate(session.id, organizationId, tx);

    const createdPayment = await paymentRepo.createPayment(
      {
        organizationId,
        parkingSessionId: session.id,
        userId: user.id,
        amount: session.amountDue!,
        currency: "RWF",
        provider: "MTN_MOMO",
        providerReference,
        phoneNumber: normalizedPhone,
        status: "PENDING",
      },
      tx
    );

    await sessionService.transitionSession(tx, {
      sessionId: session.id,
      organizationId,
      to: "PAYMENT_PENDING",
      actorUserId: user.id,
      ipAddress: context?.ipAddress,
    });

    await AuditService.log(tx, {
      organizationId,
      actorUserId: user.id,
      action: "PAYMENT_INITIATED",
      entityType: "PAYMENT",
      entityId: createdPayment.id,
      metadata: {
        parkingSessionId: session.id,
        ticketNumber: session.ticketNumber,
        amount: createdPayment.amount,
        providerReference,
        maskedPhone: maskPhoneNumber(normalizedPhone),
      },
      ipAddress: context?.ipAddress,
    });

    return createdPayment;
  });

  // Dispatch payment to MTN outside the DB transaction
  const client = context?.momoInstance ?? momoClient;
  try {
    await client.requestToPay({
      referenceId: providerReference,
      amount: payment.amount,
      currency: payment.currency,
      externalId: session.ticketNumber,
      payerPhone: normalizedPhone,
      payerMessage: input.payerMessage || `Payment for ticket ${session.ticketNumber}`,
      payeeNote: `ParkFlow - ${lot.name}`,
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    // If MTN call fails synchronously, update payment to FAILED and session to PAYMENT_FAILED
    await db.transaction(async (tx) => {
      await paymentRepo.updatePayment(
        payment.id,
        {
          status: "FAILED",
          failureReason: errorMessage || "Failed to initiate payment on MTN MoMo",
          completedAt: new Date(),
        },
        tx
      );

      await sessionService.transitionSession(tx, {
        sessionId: session.id,
        organizationId,
        to: "PAYMENT_FAILED",
        actorUserId: user.id,
        ipAddress: context?.ipAddress,
      });

      await AuditService.log(tx, {
        organizationId,
        actorUserId: user.id,
        action: "PAYMENT_INITIATION_FAILED",
        entityType: "PAYMENT",
        entityId: payment.id,
        metadata: {
          error: errorMessage,
          providerReference,
        },
        ipAddress: context?.ipAddress,
      });
    });

    throw err;
  }

  return toPaymentView(payment);
};

/**
 * Checks the status of a payment.
 * If status is PENDING, queries the authoritative MTN Collections API, updates the DB,
 * and if SUCCESSFUL, completes the session and frees the slot in one transaction.
 */
export const getPaymentStatus = async (
  user: AuthUser,
  paymentId: string,
  context?: { ipAddress?: string; momoInstance?: MomoClient }
): Promise<{ payment: PaymentView; receipt?: ReceiptView }> => {
  const organizationId = requireOrganizationId(user);

  const payment = await paymentRepo.findById(paymentId, organizationId);
  if (!payment) {
    throw notFound();
  }

  if (payment.status !== "PENDING") {
    if (payment.status === "SUCCESSFUL") {
      const receipt = await paymentRepo.findReceiptByPaymentId(
        payment.id,
        organizationId
      );
      return {
        payment: toPaymentView(payment),
        receipt: receipt ? toReceiptView(receipt) : undefined,
      };
    }
    return { payment: toPaymentView(payment) };
  }

  // Payment is PENDING; check with MTN MoMo
  const client = context?.momoInstance ?? momoClient;
  const mtnStatus = await client.getTransactionStatus(payment.providerReference);

  if (mtnStatus.status === "SUCCESSFUL") {
    const result = await db.transaction(async (tx) => {
      const lockedPayment = await paymentRepo.findByIdForUpdate(
        payment.id,
        organizationId,
        tx
      );
      if (!lockedPayment) throw notFound();

      // Idempotency: if already marked SUCCESSFUL by concurrent webhook/poll
      if (lockedPayment.status === "SUCCESSFUL") {
        const existingReceipt = await paymentRepo.findReceiptByPaymentId(
          payment.id,
          organizationId,
          tx
        );
        return { payment: lockedPayment, receipt: existingReceipt };
      }

      const updatedPayment = await paymentRepo.updatePayment(
        lockedPayment.id,
        {
          status: "SUCCESSFUL",
          externalTransactionId: mtnStatus.financialTransactionId ?? null,
          completedAt: new Date(),
          rawResponse: mtnStatus as unknown as Record<string, unknown>,
        },
        tx
      );

      const receiptNumber = generateReceiptNumber();
      const receipt = await paymentRepo.createReceipt(
        {
          organizationId,
          paymentId: lockedPayment.id,
          parkingSessionId: lockedPayment.parkingSessionId,
          receiptNumber,
          amount: lockedPayment.amount,
          currency: lockedPayment.currency,
          provider: "MTN_MOMO",
          payerPhone: lockedPayment.phoneNumber,
          maskedPhone: maskPhoneNumber(lockedPayment.phoneNumber),
          transactionReference:
            mtnStatus.financialTransactionId || lockedPayment.providerReference,
          issuedAt: new Date(),
          metadata: {
            financialTransactionId: mtnStatus.financialTransactionId,
            externalId: mtnStatus.externalId,
          },
        },
        tx
      );

      // Completes the session AND releases the parking slot in the SAME transaction!
      await sessionService.completeSession(tx, {
        sessionId: lockedPayment.parkingSessionId,
        organizationId,
        actorUserId: user.id,
        manual: false,
        ipAddress: context?.ipAddress,
      });

      await AuditService.log(tx, {
        organizationId,
        actorUserId: user.id,
        action: "PAYMENT_COMPLETED",
        entityType: "PAYMENT",
        entityId: lockedPayment.id,
        metadata: {
          receiptNumber,
          amount: lockedPayment.amount,
          externalTransactionId: mtnStatus.financialTransactionId,
        },
        ipAddress: context?.ipAddress,
      });

      return { payment: updatedPayment!, receipt };
    });

    return {
      payment: toPaymentView(result.payment),
      receipt: result.receipt ? toReceiptView(result.receipt) : undefined,
    };
  }

  if (mtnStatus.status === "FAILED") {
    const updatedPayment = await db.transaction(async (tx) => {
      const lockedPayment = await paymentRepo.findByIdForUpdate(
        payment.id,
        organizationId,
        tx
      );
      if (!lockedPayment) throw notFound();

      if (lockedPayment.status !== "PENDING") {
        return lockedPayment;
      }

      const updated = await paymentRepo.updatePayment(
        lockedPayment.id,
        {
          status: "FAILED",
          failureReason:
            mtnStatus.reason?.message || "Payment was failed or rejected by MTN MoMo",
          completedAt: new Date(),
          rawResponse: mtnStatus as unknown as Record<string, unknown>,
        },
        tx
      );

      await sessionService.transitionSession(tx, {
        sessionId: lockedPayment.parkingSessionId,
        organizationId,
        to: "PAYMENT_FAILED",
        actorUserId: user.id,
        ipAddress: context?.ipAddress,
      });

      await AuditService.log(tx, {
        organizationId,
        actorUserId: user.id,
        action: "PAYMENT_FAILED",
        entityType: "PAYMENT",
        entityId: lockedPayment.id,
        metadata: {
          reason: mtnStatus.reason,
          providerReference: lockedPayment.providerReference,
        },
        ipAddress: context?.ipAddress,
      });

      return updated!;
    });

    return { payment: toPaymentView(updatedPayment) };
  }

  // Still PENDING
  return { payment: toPaymentView(payment) };
};

/**
 * Processes an MTN MoMo incoming webhook.
 * Always verifies payment status with MTN Collections API before marking successful.
 */
export const handleWebhook = async (
  payload: MomoWebhookPayload,
  referenceFromHeader?: string | null,
  context?: { ipAddress?: string; momoInstance?: MomoClient }
): Promise<{ received: boolean; processed: boolean; status?: string }> => {
  // Determine reference identifier
  const reference =
    referenceFromHeader ||
    payload.externalId;

  let payment: Payment | null = null;
  if (reference) {
    payment = await paymentRepo.findByProviderReference(reference);
  }

  if (!payment) {
    console.warn(
      `[MomoWebhook] Payment reference "${reference}" not found in ParkFlow records.`
    );
    return { received: true, processed: false };
  }

  // If already resolved, return early (idempotent)
  if (payment.status !== "PENDING") {
    return { received: true, processed: true, status: payment.status };
  }

  // Verify directly with MTN Collections API to prevent forged webhook callbacks
  const client = context?.momoInstance ?? momoClient;
  const mtnStatus = await client.getTransactionStatus(payment.providerReference);

  if (mtnStatus.status === "SUCCESSFUL") {
    await db.transaction(async (tx) => {
      const locked = await paymentRepo.findByIdForUpdate(
        payment!.id,
        payment!.organizationId,
        tx
      );
      if (!locked || locked.status === "SUCCESSFUL") return;

      await paymentRepo.updatePayment(
        locked.id,
        {
          status: "SUCCESSFUL",
          externalTransactionId: mtnStatus.financialTransactionId ?? null,
          completedAt: new Date(),
          rawResponse: mtnStatus as unknown as Record<string, unknown>,
        },
        tx
      );

      const receiptNumber = generateReceiptNumber();
      await paymentRepo.createReceipt(
        {
          organizationId: locked.organizationId,
          paymentId: locked.id,
          parkingSessionId: locked.parkingSessionId,
          receiptNumber,
          amount: locked.amount,
          currency: locked.currency,
          provider: "MTN_MOMO",
          payerPhone: locked.phoneNumber,
          maskedPhone: maskPhoneNumber(locked.phoneNumber),
          transactionReference:
            mtnStatus.financialTransactionId || locked.providerReference,
          issuedAt: new Date(),
          metadata: {
            financialTransactionId: mtnStatus.financialTransactionId,
            webhookReceived: true,
          },
        },
        tx
      );

      await sessionService.completeSession(tx, {
        sessionId: locked.parkingSessionId,
        organizationId: locked.organizationId,
        actorUserId: null,
        manual: false,
        reason: "MTN MoMo Webhook Payment Confirmation",
        ipAddress: context?.ipAddress,
      });

      await AuditService.log(tx, {
        organizationId: locked.organizationId,
        actorUserId: null,
        action: "PAYMENT_COMPLETED_WEBHOOK",
        entityType: "PAYMENT",
        entityId: locked.id,
        metadata: {
          receiptNumber,
          financialTransactionId: mtnStatus.financialTransactionId,
        },
        ipAddress: context?.ipAddress,
      });
    });

    return { received: true, processed: true, status: "SUCCESSFUL" };
  }

  if (mtnStatus.status === "FAILED") {
    await db.transaction(async (tx) => {
      const locked = await paymentRepo.findByIdForUpdate(
        payment!.id,
        payment!.organizationId,
        tx
      );
      if (!locked || locked.status !== "PENDING") return;

      await paymentRepo.updatePayment(
        locked.id,
        {
          status: "FAILED",
          failureReason:
            mtnStatus.reason?.message || "Payment failed on MTN MoMo (webhook verified)",
          completedAt: new Date(),
          rawResponse: mtnStatus as unknown as Record<string, unknown>,
        },
        tx
      );

      await sessionService.transitionSession(tx, {
        sessionId: locked.parkingSessionId,
        organizationId: locked.organizationId,
        to: "PAYMENT_FAILED",
        actorUserId: null,
        ipAddress: context?.ipAddress,
      });

      await AuditService.log(tx, {
        organizationId: locked.organizationId,
        actorUserId: null,
        action: "PAYMENT_FAILED_WEBHOOK",
        entityType: "PAYMENT",
        entityId: locked.id,
        metadata: {
          reason: mtnStatus.reason,
        },
        ipAddress: context?.ipAddress,
      });
    });

    return { received: true, processed: true, status: "FAILED" };
  }

  return { received: true, processed: true, status: mtnStatus.status };
};

/**
 * Retrieves payment details by ID.
 */
export const getPayment = async (
  user: AuthUser,
  paymentId: string
): Promise<PaymentView> => {
  const organizationId = requireOrganizationId(user);
  const payment = await paymentRepo.findById(paymentId, organizationId);
  if (!payment) {
    throw notFound();
  }
  return toPaymentView(payment);
};

/**
 * Retrieves paginated payment history initiated by the authenticated user.
 */
export const getMyPayments = async (
  user: AuthUser,
  query: MyPaymentsQuery
): Promise<PaginatedResult<PaymentView>> => {
  const organizationId = requireOrganizationId(user);
  const result = await paymentRepo.listPaymentsByUser(
    user.id,
    organizationId,
    query
  );

  return {
    data: result.data.map(toPaymentView),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / query.pageSize),
    },
  };
};

/**
 * Retrieves the receipt for a completed payment.
 */
export const getReceipt = async (
  user: AuthUser,
  paymentId: string
): Promise<ReceiptView> => {
  const organizationId = requireOrganizationId(user);

  const payment = await paymentRepo.findById(paymentId, organizationId);
  if (!payment) {
    throw notFound();
  }

  const receipt = await paymentRepo.findReceiptByPaymentId(
    paymentId,
    organizationId
  );
  if (!receipt) {
    throw new AppError(
      ERROR_CODES.RECEIPT_NOT_FOUND,
      "No receipt found for this payment. Ensure payment has completed successfully."
    );
  }

  return toReceiptView(receipt);
};
