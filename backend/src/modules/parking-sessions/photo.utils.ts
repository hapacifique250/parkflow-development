import { randomUUID } from "node:crypto";
import type { PhotoCaptureType } from "@/db/schemas/vehicle-photo.schema.js";

export const ALLOWED_PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export const isAllowedPhotoMimeType = (mimeType: string): mimeType is AllowedPhotoMimeType =>
  (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(mimeType);

export const generatePhotoObjectKey = (
  organizationId: string,
  lotId: string,
  _captureType: PhotoCaptureType,
  now = new Date(),
  id: string = randomUUID()
): string => {
  const date = now.toISOString();
  return `${organizationId}/${lotId}/${date.slice(0, 4)}/${date.slice(5, 7)}/${date.slice(8, 10)}/${id}.jpg`;
};
