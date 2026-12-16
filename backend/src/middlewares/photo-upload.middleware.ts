import multer, { MulterError } from "multer";
import type { Request, Response, NextFunction } from "express";
import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.storage.maxBytes, files: 1 },
});

export const photoUpload = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.is("multipart/form-data")) {
    next(new AppError(ERROR_CODES.MULTIPART_REQUIRED));
    return;
  }
  upload.single("photo")(req, _res, (error: unknown) => {
    if (!error) {
      if (req.body && typeof req.body === "object") {
        delete req.body.photo;
      }
      next();
      return;
    }
    if (error instanceof MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(new AppError(ERROR_CODES.PHOTO_TOO_LARGE));
        return;
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE") {
        next(new AppError(
          ERROR_CODES.VALIDATION_FAILED,
          `Unexpected file field "${error.field}". Expected "photo".`,
          { field: error.field }
        ));
        return;
      }
      if (error.code === "LIMIT_FILE_COUNT") {
        next(new AppError(ERROR_CODES.VALIDATION_FAILED, "Only one photo file is allowed."));
        return;
      }
      next(new AppError(ERROR_CODES.BAD_REQUEST, "Invalid multipart upload."));
      return;
    }
    next(new AppError(ERROR_CODES.BAD_REQUEST, "Invalid multipart upload."));
  });
};
