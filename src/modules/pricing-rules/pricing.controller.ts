import { type Request, type Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";
import * as service from "./pricing.service.js";
import {
  CreatePricingRuleSchema,
  CurrentPricingQuerySchema,
  ListPricingRulesQuerySchema,
  LotIdParamSchema,
  PricingRuleIdParamSchema,
  PreviewPricingSchema,
  ReplacePricingRuleSchema,
} from "./pricing.types.js";

const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

const auditContext = (req: Request) => ({ ip: req.ip });

export const listRules = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const filters = parseWith(ListPricingRulesQuerySchema, req.query);
    const rules = await service.list(user, lotId, filters);
    return ApiResponse.ok(res, { rules });
  }
);

export const getCurrentRule = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const { vehicleType } = parseWith(CurrentPricingQuerySchema, req.query);
    const rule = await service.current(user, lotId, vehicleType);
    return ApiResponse.ok(res, { rule });
  }
);

export const createRule = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const input = parseWith(CreatePricingRuleSchema, req.body);
    const rule = await service.create(user, lotId, input, auditContext(req));
    return ApiResponse.created(res, { rule }, "Pricing rule created successfully");
  }
);

export const replaceRule = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { id } = parseWith(PricingRuleIdParamSchema, req.params);
    const input = parseWith(ReplacePricingRuleSchema, req.body);
    const rule = await service.replace(user, id, input, auditContext(req));
    return ApiResponse.created(res, { rule }, "Pricing rule version created successfully");
  }
);

export const deactivateRule = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { id } = parseWith(PricingRuleIdParamSchema, req.params);
    const rule = await service.deactivate(user, id, auditContext(req));
    return ApiResponse.ok(res, { rule }, "Pricing rule deactivated successfully");
  }
);

export const previewFee = asyncHandler(
  async (req: Request, res: Response) => {
    const user = currentUser(req);
    const { lotId } = parseWith(LotIdParamSchema, req.params);
    const input = parseWith(PreviewPricingSchema, req.body);
    const fee = await service.preview(user, lotId, input);
    return ApiResponse.ok(res, { fee });
  }
);
