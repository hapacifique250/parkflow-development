import { type Request, type Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import * as service from "./lot.service.js";
import {
  CreateLotSchema,
  UpdateLotSchema,
  LotIdParamSchema,
  type AuditContext,
} from "./lot.types.js";

const contextOf = (req: Request): AuditContext => ({
  ip: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

export const listLots = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const lots = await service.listAccessibleLots(user);
    return ApiResponse.ok(res, { lots });
  }
);

export const getLot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const lot = await service.getLotById(user, lotId);
    return ApiResponse.ok(res, { lot });
  }
);

export const createLot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const input = parseWith(CreateLotSchema, req.body);
    const lot = await service.createLot(user, input, contextOf(req));
    return ApiResponse.created(res, { lot }, "Parking lot created successfully");
  }
);

export const updateLot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const input = parseWith(UpdateLotSchema, req.body);
    const lot = await service.updateLot(user, lotId, input, contextOf(req));
    return ApiResponse.ok(res, { lot }, "Parking lot updated successfully");
  }
);

