import { createHash } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { PhotoCaptureType } from "@/db/schemas/vehicle-photo.schema.js";
import { generatePhotoObjectKey, isAllowedPhotoMimeType } from "./photo.utils.js";

export interface ProcessedPhoto {
  processedBuffer: Buffer;
  contentType: "image/jpeg";
  width: number;
  height: number;
  byteSize: number;
  checksumSha256: string;
  objectKey: string;
}

export const processPhoto = async (
  buffer: Buffer,
  context: { organizationId: string; lotId: string; captureType: PhotoCaptureType }
): Promise<ProcessedPhoto> => {
  if (buffer.byteLength > config.storage.maxBytes) throw new AppError(ERROR_CODES.PHOTO_TOO_LARGE);
  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !isAllowedPhotoMimeType(detected.mime)) {
    throw new AppError(ERROR_CODES.PHOTO_TYPE_NOT_ALLOWED);
  }

  try {
    const result = await sharp(buffer, { failOn: "error", limitInputPixels: 50_000_000 })
      .rotate()
      .resize({
        width: config.storage.maxDimension,
        height: config.storage.maxDimension,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: config.storage.jpegQuality })
      .toBuffer({ resolveWithObject: true });

    return {
      processedBuffer: result.data,
      contentType: "image/jpeg",
      width: result.info.width,
      height: result.info.height,
      byteSize: result.data.byteLength,
      checksumSha256: createHash("sha256").update(result.data).digest("hex"),
      objectKey: generatePhotoObjectKey(context.organizationId, context.lotId, context.captureType),
    };
  } catch {
    throw new AppError(ERROR_CODES.PHOTO_INVALID_IMAGE);
  }
};
