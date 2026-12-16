import { type Request, type Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import * as service from "./session.service.js";
import {
  CheckoutSchema,
  CreateEntrySchema,
  IdempotencyKeySchema,
  ListActiveQuerySchema,
  ReasonBodySchema,
  SearchSessionsQuerySchema,
  SessionIdParamSchema,
  type SessionAuditContext,
} from "./session.types.js";

const contextOf = (req: Request): SessionAuditContext => ({
  ip: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

export const createEntry = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const body = parseWith(CreateEntrySchema, req.body);
  if (!req.file) throw new AppError(ERROR_CODES.PHOTO_REQUIRED);
  const header = req.get("Idempotency-Key");
  const idempotencyKey = header ? parseWith(IdempotencyKeySchema, header) : undefined;

  const result = await service.createEntry(user, { ...body, idempotencyKey }, req.file.buffer, contextOf(req));
  const data = {
    session: result.session,
    vehicle: result.vehicle,
    isNewVehicle: result.isNewVehicle,
    vehicleTypeMismatch: result.vehicleTypeMismatch,
    qrPayload: result.qrPayload,
  };

  if (result.replayed) {
    return ApiResponse.ok(res, data, "Existing parking session returned");
  }
  return ApiResponse.created(res, data, "Vehicle entry recorded successfully");
});

export const listActive = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const query = parseWith(ListActiveQuerySchema, req.query);
  const result = await service.listActive(user, query);
  return ApiResponse.paginated(
    res,
    result.sessions,
    { page: result.page, limit: result.pageSize, total: result.total },
    "Active parking sessions retrieved successfully"
  );
});

export const searchSessions = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const query = parseWith(SearchSessionsQuerySchema, req.query);
  const result = await service.search(user, query);
  return ApiResponse.paginated(
    res,
    result.sessions,
    { page: result.page, limit: result.pageSize, total: result.total },
    "Parking sessions retrieved successfully"
  );
});

export const getSession = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = parseWith(SessionIdParamSchema, req.params);
  const session = await service.getById(user, id);
  return ApiResponse.ok(res, { session });
});

export const checkoutSession = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = parseWith(SessionIdParamSchema, req.params);
  parseWith(CheckoutSchema, req.body);
  if (!req.file) throw new AppError(ERROR_CODES.PHOTO_REQUIRED);
  const result = await service.checkout(user, id, req.file.buffer, contextOf(req));
  return ApiResponse.ok(
    res,
    {
      session: result.session,
      summary: result.summary,
      autoCompleted: result.autoCompleted,
    },
    result.replayed ? "Checkout already started" : "Checkout calculated successfully"
  );
});

export const completeSession = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = parseWith(SessionIdParamSchema, req.params);
  const input = parseWith(ReasonBodySchema, req.body);
  const session = await service.completeManually(user, id, input, contextOf(req));
  return ApiResponse.ok(res, { session }, "Parking session completed manually");
});

export const cancelSession = asyncHandler(async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = parseWith(SessionIdParamSchema, req.params);
  const input = parseWith(ReasonBodySchema, req.body);
  const session = await service.cancel(user, id, input, contextOf(req));
  return ApiResponse.ok(res, { session }, "Parking session cancelled");
});
