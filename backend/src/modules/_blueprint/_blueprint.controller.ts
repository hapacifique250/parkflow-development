import { Request, Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import * as service from "./_blueprint.service.js";
import { ApiResponse } from "@/utils/api-response.js";

export const create = asyncHandler(async (req: Request, res: Response) => {
    const result = await service.createEntity();
    return ApiResponse.created(res, result);
});

export const getAll = asyncHandler(async (req: Request, res: Response) => {
    const data = await service.findAll();
    return ApiResponse.ok(res, data);
});