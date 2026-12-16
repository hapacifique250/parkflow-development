import { type Request, type Response } from "express";
import { asyncHandler } from "@/utils/async-handler.js";
import { ApiResponse } from "@/utils/api-response.js";
import { parseWith } from "@/utils/validate.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { AuthUser } from "@/types/auth.t.js";

import * as service from "./auth.service.js";
import {
  ChangePasswordSchema,
  CreateStaffSchema,
  ForgotPasswordSchema,
  LoginSchema,
  RefreshTokenSchema,
  RegisterSchema,
  ResetPasswordSchema,
  type AuthContext,
} from "./auth.types.js";

const contextOf = (req: Request): AuthContext => ({
  ip: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

/** `authenticate` guarantees this; the guard keeps TypeScript (and mistakes) honest. */
const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw new AppError(ERROR_CODES.UNAUTHORIZED);
  return req.user;
};

export const register = asyncHandler(async (req: Request, res: Response) => {
  const input = parseWith(RegisterSchema, req.body);
  const result = await service.register(input, contextOf(req));
  return ApiResponse.created(res, result, "Account created successfully");
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const input = parseWith(LoginSchema, req.body);
  const result = await service.login(input, contextOf(req));
  return ApiResponse.ok(res, result, "Login successful");
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = parseWith(RefreshTokenSchema, req.body);
  const result = await service.refresh(refreshToken, contextOf(req));
  return ApiResponse.ok(res, result, "Token refreshed");
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = parseWith(RefreshTokenSchema, req.body);
  await service.logout(refreshToken);
  return ApiResponse.ok(res, null, "Logged out");
});

export const logoutAll = asyncHandler(async (req: Request, res: Response) => {
  await service.logoutAll(currentUser(req).id);
  return ApiResponse.ok(res, null, "Logged out from all devices");
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await service.getProfile(currentUser(req).id);
  return ApiResponse.ok(res, { user });
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const input = parseWith(ChangePasswordSchema, req.body);
  const result = await service.changePassword(currentUser(req).id, input, contextOf(req));
  return ApiResponse.ok(res, result, "Password changed. Other devices were signed out.");
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const { email } = parseWith(ForgotPasswordSchema, req.body);
  await service.forgotPassword(email);
  // Identical response whether or not the account exists.
  return ApiResponse.ok(res, null, "If an account exists for that email, a reset link has been sent.");
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = parseWith(ResetPasswordSchema, req.body);
  await service.resetPassword(input);
  return ApiResponse.ok(res, null, "Password reset successful. Please sign in.");
});

export const createStaff = asyncHandler(async (req: Request, res: Response) => {
  const input = parseWith(CreateStaffSchema, req.body);
  const user = await service.createStaff(currentUser(req), input);
  return ApiResponse.created(res, { user }, "Staff account created");
});
