import type { Request, Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import * as service from "./payment.service.js";
import {
  InitiatePaymentSchema,
  MomoWebhookSchema,
  MyPaymentsQuerySchema,
  PaymentIdParamSchema,
} from "./payment.types.js";

const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

export const initiatePayment = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const body = parseWith(InitiatePaymentSchema, req.body);
    const payment = await service.initiatePayment(user, body, {
      ipAddress: req.ip,
    });
    return ApiResponse.created(
      res,
      payment,
      "MTN MoMo payment initiated successfully. Please prompt the user to approve on their handset."
    );
  }
);

export const getPaymentStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { paymentId } = parseWith(PaymentIdParamSchema, req.params);
    const result = await service.getPaymentStatus(user, paymentId, {
      ipAddress: req.ip,
    });
    return ApiResponse.ok(res, result, "Payment status checked successfully.");
  }
);

export const getMyPayments = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const query = parseWith(MyPaymentsQuerySchema, req.query);
    const result = await service.getMyPayments(user, query);
    return ApiResponse.paginated(
      res,
      result.data,
      {
        page: result.pagination.page,
        limit: result.pagination.pageSize,
        total: result.pagination.total,
        totalPages: result.pagination.totalPages,
      },
      "Payments retrieved successfully."
    );
  }
);

export const getPayment = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { paymentId } = parseWith(PaymentIdParamSchema, req.params);
  const payment = await service.getPayment(user, paymentId);
  return ApiResponse.ok(res, payment, "Payment retrieved successfully.");
});

export const getReceipt = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { paymentId } = parseWith(PaymentIdParamSchema, req.params);
  const receipt = await service.getReceipt(user, paymentId);
  return ApiResponse.ok(res, receipt, "Payment receipt retrieved successfully.");
});

export const handleMomoWebhook = asyncHandler(
  async (req: Request, res: Response) => {
    const payload = parseWith(MomoWebhookSchema, req.body);
    const referenceFromHeader =
      req.get("x-reference-id") || req.get("X-Reference-Id") || null;

    const result = await service.handleWebhook(
      payload,
      referenceFromHeader,
      { ipAddress: req.ip }
    );

    return ApiResponse.ok(res, result, "Webhook processed.");
  }
);
