import { type Request, type Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import * as service from "./slot.service.js";
import {
  SlotIdParamSchema,
  ListSlotsQuerySchema,
  CreateSlotSchema,
  BulkCreateSlotsSchema,
  UpdateSlotSchema,
} from "./slot.types.js";
import { LotIdParamSchema } from "@/modules/lots/lot.types.js";
import type { AuditContext } from "@/modules/lots/lot.types.js";

const contextOf = (req: Request): AuditContext => ({
  ip: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

export const listSlots = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const filters = parseWith(ListSlotsQuerySchema, req.query);
    const result = await service.listSlots(user, lotId, filters);
    return ApiResponse.ok(res, result);
  }
);

export const createSlot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const input = parseWith(CreateSlotSchema, req.body);
    const slot = await service.createSlot(user, lotId, input, contextOf(req));
    return ApiResponse.created(res, { slot }, "Parking slot created successfully");
  }
);

export const bulkCreateSlots = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const input = parseWith(BulkCreateSlotsSchema, req.body);
    const result = await service.bulkCreate(user, lotId, input, contextOf(req));
    return ApiResponse.created(
      res,
      result,
      "Parking slots created successfully"
    );
  }
);

export const updateSlot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { slotId } = parseWith(SlotIdParamSchema, req.params);
    const input = parseWith(UpdateSlotSchema, req.body);
    const slot = await service.updateSlot(user, slotId, input, contextOf(req));
    return ApiResponse.ok(res, { slot }, "Parking slot updated successfully");
  }
);

export const deleteSlot = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { slotId } = parseWith(SlotIdParamSchema, req.params);
    await service.deleteSlot(user, slotId, contextOf(req));
    return ApiResponse.ok(res, null, "Parking slot deleted successfully");
  }
);

