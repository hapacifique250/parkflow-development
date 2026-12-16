/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import { MomoClient } from "@/shared/services/momo/momo-client.js";

const mockSessionRepo = {
  findViewById: jest.fn<any>(),
  findByIdForUpdate: jest.fn<any>(),
};

const mockSessionService = {
  transitionSession: jest.fn<any>(),
  completeSession: jest.fn<any>(),
};

const mockPaymentRepo = {
  createPayment: jest.fn<any>(),
  findById: jest.fn<any>(),
  findByIdForUpdate: jest.fn<any>(),
  findByProviderReference: jest.fn<any>(),
  findPendingBySessionId: jest.fn<any>(),
  updatePayment: jest.fn<any>(),
  createReceipt: jest.fn<any>(),
  findReceiptByPaymentId: jest.fn<any>(),
  listPaymentsByUser: jest.fn<any>(),
};

const mockLotRepo = {
  isLotAccessible: jest.fn<any>(),
};

const mockAuditService = {
  AuditService: {
    log: jest.fn<any>(),
  },
};

const mockDb = {
  transaction: jest.fn<any>(async (cb: any) => cb({})),
};

jest.unstable_mockModule("@/modules/parking-sessions/session.repo.js", () => mockSessionRepo);
jest.unstable_mockModule("@/modules/parking-sessions/session.service.js", () => mockSessionService);
jest.unstable_mockModule("@/modules/payments/payment.repo.js", () => mockPaymentRepo);
jest.unstable_mockModule("@/modules/lots/lot.repo.js", () => mockLotRepo);
jest.unstable_mockModule("@/shared/services/audit.service.js", () => mockAuditService);
jest.unstable_mockModule("@/db/index.js", () => ({ db: mockDb }));

const { initiatePayment, getPaymentStatus, getReceipt, handleWebhook } = await import(
  "@/modules/payments/payment.service.js"
);

describe("Payment Service", () => {
  const mockUser: AuthUser = {
    id: "user-123",
    organizationId: "org-456",
    role: "ATTENDANT",
    name: "John Attendant",
    email: "john@parkflow.rw",
    phone: "+250788111222",
  };

  const mockSession = {
    id: "session-789",
    organizationId: "org-456",
    lotId: "lot-1",
    slotId: "slot-1",
    vehicleId: "veh-1",
    ticketNumber: "PKG-20261110-000001",
    status: "EXIT_PENDING",
    amountDue: 1500,
    currency: "RWF",
  };

  const mockSessionRow = {
    session: mockSession,
    vehicle: { id: "veh-1", plateNumberNormalized: "RAD123A", displayPlate: "RAD 123 A" },
    slot: { id: "slot-1", slotNumber: "A-01" },
    lot: { id: "lot-1", name: "Downtown Lot" },
  };

  let mockMomo: MomoClient;

  beforeEach(() => {
    jest.clearAllMocks();
    mockMomo = new MomoClient({ enabled: true });
    mockDb.transaction.mockImplementation(async (cb: any) => cb({}));
    mockAuditService.AuditService.log.mockResolvedValue({} as any);
  });

  describe("initiatePayment", () => {
    it("throws FORBIDDEN if user has no organizationId", async () => {
      const userWithoutOrg = { ...mockUser, organizationId: undefined as any };
      await expect(
        initiatePayment(userWithoutOrg, {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        })
      ).rejects.toThrow(AppError);
    });

    it("throws SESSION_NOT_FOUND if session does not exist", async () => {
      mockSessionRepo.findViewById.mockResolvedValue(null);
      await expect(
        initiatePayment(mockUser, {
          parkingSessionId: "unknown-session",
          phoneNumber: "0788123456",
        })
      ).rejects.toThrow(AppError);
    });

    it("throws PAYMENT_ALREADY_COMPLETED if session is already completed", async () => {
      mockSessionRepo.findViewById.mockResolvedValue({
        ...mockSessionRow,
        session: { ...mockSession, status: "COMPLETED" },
      });
      mockLotRepo.isLotAccessible.mockResolvedValue(true);

      try {
        await initiatePayment(mockUser, {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        });
        throw new Error("Should have thrown");
      } catch (err: any) {
        expect(err.code).toBe(ERROR_CODES.PAYMENT_ALREADY_COMPLETED.code);
      }
    });

    it("throws SESSION_NOT_PAYABLE if session is still ACTIVE (not checked out)", async () => {
      mockSessionRepo.findViewById.mockResolvedValue({
        ...mockSessionRow,
        session: { ...mockSession, status: "ACTIVE" },
      });
      mockLotRepo.isLotAccessible.mockResolvedValue(true);

      try {
        await initiatePayment(mockUser, {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        });
        throw new Error("Should have thrown");
      } catch (err: any) {
        expect(err.code).toBe(ERROR_CODES.SESSION_NOT_PAYABLE.code);
      }
    });

    it("throws INVALID_PAYMENT_AMOUNT if amountDue is 0 or negative", async () => {
      mockSessionRepo.findViewById.mockResolvedValue({
        ...mockSessionRow,
        session: { ...mockSession, amountDue: 0 },
      });
      mockLotRepo.isLotAccessible.mockResolvedValue(true);

      try {
        await initiatePayment(mockUser, {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        });
        throw new Error("Should have thrown");
      } catch (err: any) {
        expect(err.code).toBe(ERROR_CODES.INVALID_PAYMENT_AMOUNT.code);
      }
    });

    it("throws PAYMENT_ALREADY_PENDING if an active pending payment exists", async () => {
      mockSessionRepo.findViewById.mockResolvedValue(mockSessionRow);
      mockLotRepo.isLotAccessible.mockResolvedValue(true);
      mockPaymentRepo.findPendingBySessionId.mockResolvedValue({
        id: "existing-payment",
        status: "PENDING",
      });

      try {
        await initiatePayment(mockUser, {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        });
        throw new Error("Should have thrown");
      } catch (err: any) {
        expect(err.code).toBe(ERROR_CODES.PAYMENT_ALREADY_PENDING.code);
      }
    });

    it("successfully creates payment and transitions session to PAYMENT_PENDING", async () => {
      mockSessionRepo.findViewById.mockResolvedValue(mockSessionRow);
      mockLotRepo.isLotAccessible.mockResolvedValue(true);
      mockPaymentRepo.findPendingBySessionId.mockResolvedValue(null);
      mockSessionRepo.findByIdForUpdate.mockResolvedValue(mockSession);

      const mockCreatedPayment = {
        id: "payment-123",
        organizationId: mockUser.organizationId,
        parkingSessionId: mockSession.id,
        userId: mockUser.id,
        amount: 1500,
        currency: "RWF",
        provider: "MTN_MOMO" as const,
        providerReference: "ref-uuid-1",
        phoneNumber: "+250788123456",
        status: "PENDING" as const,
        externalTransactionId: null,
        failureReason: null,
        rawResponse: null,
        initiatedAt: new Date(),
        completedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockPaymentRepo.createPayment.mockResolvedValue(mockCreatedPayment);
      mockSessionService.transitionSession.mockResolvedValue({} as any);
      jest.spyOn(mockMomo, "requestToPay").mockResolvedValue({
        referenceId: "ref-uuid-1",
        status: "ACCEPTED",
      });

      const res = await initiatePayment(
        mockUser,
        {
          parkingSessionId: mockSession.id,
          phoneNumber: "0788123456",
        },
        { momoInstance: mockMomo }
      );

      expect(res.id).toBe("payment-123");
      expect(res.status).toBe("PENDING");
      expect(res.amount).toBe(1500);
      expect(res.maskedPhone).toBe("+25078***3456");
      expect(mockSessionService.transitionSession).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sessionId: mockSession.id,
          to: "PAYMENT_PENDING",
        })
      );
      expect(mockMomo.requestToPay).toHaveBeenCalled();
    });
  });

  describe("getPaymentStatus", () => {
    const mockPayment = {
      id: "payment-123",
      organizationId: mockUser.organizationId,
      parkingSessionId: mockSession.id,
      userId: mockUser.id,
      amount: 1500,
      currency: "RWF",
      provider: "MTN_MOMO" as const,
      providerReference: "ref-uuid-1",
      phoneNumber: "+250788123456",
      status: "PENDING" as const,
      externalTransactionId: null,
      failureReason: null,
      rawResponse: null,
      initiatedAt: new Date(),
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("verifies SUCCESSFUL status with MTN, creates receipt, and completes session", async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);
      mockPaymentRepo.findByIdForUpdate.mockResolvedValue(mockPayment);
      jest.spyOn(mockMomo, "getTransactionStatus").mockResolvedValue({
        status: "SUCCESSFUL",
        financialTransactionId: "fin-tx-888",
        amount: "1500",
        currency: "RWF",
        externalId: "PKG-001",
        payer: { partyIdType: "MSISDN", partyId: "250788123456" },
      });

      const updatedMockPayment = {
        ...mockPayment,
        status: "SUCCESSFUL" as const,
        externalTransactionId: "fin-tx-888",
        completedAt: new Date(),
      };
      mockPaymentRepo.updatePayment.mockResolvedValue(updatedMockPayment);

      const mockReceipt = {
        id: "receipt-1",
        organizationId: mockUser.organizationId,
        paymentId: mockPayment.id,
        parkingSessionId: mockSession.id,
        receiptNumber: "REC-20261110-A1B2C3",
        amount: 1500,
        currency: "RWF",
        provider: "MTN_MOMO" as const,
        payerPhone: "+250788123456",
        maskedPhone: "+25078***3456",
        transactionReference: "fin-tx-888",
        issuedAt: new Date(),
        metadata: null,
        createdAt: new Date(),
      };
      mockPaymentRepo.createReceipt.mockResolvedValue(mockReceipt);
      mockSessionService.completeSession.mockResolvedValue({} as any);

      const result = await getPaymentStatus(
        mockUser,
        mockPayment.id,
        { momoInstance: mockMomo }
      );

      expect(result.payment.status).toBe("SUCCESSFUL");
      expect(result.payment.externalTransactionId).toBe("fin-tx-888");
      expect(result.receipt).toBeDefined();
      expect(result.receipt?.receiptNumber).toBe("REC-20261110-A1B2C3");
      expect(mockSessionService.completeSession).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sessionId: mockPayment.parkingSessionId,
          organizationId: mockUser.organizationId,
        })
      );
    });

    it("handles FAILED status from MTN and transitions session to PAYMENT_FAILED", async () => {
      mockPaymentRepo.findById.mockResolvedValue(mockPayment);
      mockPaymentRepo.findByIdForUpdate.mockResolvedValue(mockPayment);
      jest.spyOn(mockMomo, "getTransactionStatus").mockResolvedValue({
        status: "FAILED",
        amount: "1500",
        currency: "RWF",
        externalId: "PKG-001",
        payer: { partyIdType: "MSISDN", partyId: "250788123456" },
        reason: { code: "PAYER_NOT_FOUND", message: "User rejected prompt" },
      });

      const updatedFailed = {
        ...mockPayment,
        status: "FAILED" as const,
        failureReason: "User rejected prompt",
        completedAt: new Date(),
      };
      mockPaymentRepo.updatePayment.mockResolvedValue(updatedFailed);
      mockSessionService.transitionSession.mockResolvedValue({} as any);

      const result = await getPaymentStatus(
        mockUser,
        mockPayment.id,
        { momoInstance: mockMomo }
      );

      expect(result.payment.status).toBe("FAILED");
      expect(result.payment.failureReason).toBe("User rejected prompt");
      expect(mockSessionService.transitionSession).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sessionId: mockPayment.parkingSessionId,
          to: "PAYMENT_FAILED",
        })
      );
    });
  });

  describe("getReceipt", () => {
    it("throws RECEIPT_NOT_FOUND when receipt does not exist", async () => {
      mockPaymentRepo.findById.mockResolvedValue({
        id: "payment-1",
        organizationId: mockUser.organizationId,
      });
      mockPaymentRepo.findReceiptByPaymentId.mockResolvedValue(null);

      try {
        await getReceipt(mockUser, "payment-1");
        throw new Error("Should have thrown");
      } catch (err: any) {
        expect(err.code).toBe(ERROR_CODES.RECEIPT_NOT_FOUND.code);
      }
    });
  });

  describe("handleWebhook", () => {
    it("processes webhook by verifying MTN status directly and completing session", async () => {
      const mockPayment = {
        id: "payment-web-1",
        organizationId: "org-456",
        parkingSessionId: "session-1",
        userId: "user-1",
        amount: 2000,
        currency: "RWF",
        provider: "MTN_MOMO" as const,
        providerReference: "ref-web-123",
        phoneNumber: "+250788999888",
        status: "PENDING" as const,
      };

      mockPaymentRepo.findByProviderReference.mockResolvedValue(mockPayment);
      mockPaymentRepo.findByIdForUpdate.mockResolvedValue(mockPayment);
      jest.spyOn(mockMomo, "getTransactionStatus").mockResolvedValue({
        status: "SUCCESSFUL",
        financialTransactionId: "fin-webhook-777",
        amount: "2000",
        currency: "RWF",
        externalId: "PKG-009",
        payer: { partyIdType: "MSISDN", partyId: "250788999888" },
      });

      mockPaymentRepo.updatePayment.mockResolvedValue({
        ...mockPayment,
        status: "SUCCESSFUL",
      } as any);
      mockPaymentRepo.createReceipt.mockResolvedValue({} as any);
      mockSessionService.completeSession.mockResolvedValue({} as any);

      const res = await handleWebhook(
        {
          financialTransactionId: "fin-webhook-777",
          status: "SUCCESSFUL",
        },
        "ref-web-123",
        { momoInstance: mockMomo }
      );

      expect(res.received).toBe(true);
      expect(res.processed).toBe(true);
      expect(res.status).toBe("SUCCESSFUL");
      expect(mockSessionService.completeSession).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          sessionId: "session-1",
          organizationId: "org-456",
          actorUserId: null,
        })
      );
    });
  });
});
