import { describe, expect, it } from "@jest/globals";
import sharp from "sharp";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import { config } from "@/config/env.js";
import { CreateEntrySchema } from "@/modules/parking-sessions/session.types.js";
import { generatePhotoObjectKey } from "@/modules/parking-sessions/photo.utils.js";
import { processPhoto } from "@/modules/parking-sessions/photo.service.js";
import { MemoryStorageProvider } from "@/shared/services/storage/memory-storage.provider.js";

const createJpeg = async (width: number, height: number): Promise<Buffer> =>
  sharp({
    create: { width, height, channels: 3, background: { r: 12, g: 34, b: 56 } },
  }).jpeg().toBuffer();

describe("vehicle photo processing", () => {
  it("generates a UTC date key without accepting a filename or plate", () => {
    const key = generatePhotoObjectKey(
      "org-id",
      "lot-id",
      "ENTRY",
      new Date("2026-11-06T00:15:00.000Z"),
      "photo-id"
    );
    expect(key).toBe("org-id/lot-id/2026/11/06/photo-id.jpg");
  });

  it("rejects text bytes regardless of a client filename", async () => {
    await expect(processPhoto(Buffer.from("not an image named vehicle.jpg"), {
      organizationId: "org-id",
      lotId: "lot-id",
      captureType: "ENTRY",
    })).rejects.toMatchObject({ code: ERROR_CODES.PHOTO_TYPE_NOT_ALLOWED.code });
  });

  it("reports corrupt image bytes as an invalid image", async () => {
    await expect(processPhoto(Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]), {
      organizationId: "org-id",
      lotId: "lot-id",
      captureType: "ENTRY",
    })).rejects.toMatchObject({ code: ERROR_CODES.PHOTO_INVALID_IMAGE.code });
  });

  it("rejects input over the configured size before decoding", async () => {
    const buffer = Buffer.alloc(config.storage.maxBytes + 1);
    await expect(processPhoto(buffer, {
      organizationId: "org-id",
      lotId: "lot-id",
      captureType: "ENTRY",
    })).rejects.toMatchObject({ code: ERROR_CODES.PHOTO_TOO_LARGE.code });
  });

  it("re-encodes as metadata-free JPEG, caps dimensions and does not enlarge", async () => {
    const large = await createJpeg(2400, 1200);
    const processed = await processPhoto(large, {
      organizationId: "org-id",
      lotId: "lot-id",
      captureType: "ENTRY",
    });
    expect(processed.contentType).toBe("image/jpeg");
    expect(Math.max(processed.width, processed.height)).toBeLessThanOrEqual(config.storage.maxDimension);
    expect(processed.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    const metadata = await sharp(processed.processedBuffer).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.exif).toBeUndefined();
    expect(metadata.icc).toBeUndefined();

    const small = await createJpeg(200, 100);
    const smallProcessed = await processPhoto(small, {
      organizationId: "org-id",
      lotId: "lot-id",
      captureType: "ENTRY",
    });
    expect(smallProcessed.width).toBe(200);
    expect(smallProcessed.height).toBe(100);
  });
});

describe("multipart entry field schema", () => {
  it("reports specific required field messages", () => {
    const result = CreateEntrySchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("lotId is required");
    }
  });

  it("treats empty optional owner fields as absent", () => {
    const result = CreateEntrySchema.safeParse({
      lotId: "b3f07a51-5bf3-4df4-82a1-1fa1212891f1",
      slotId: "7c98b64e-0a56-4221-a4b5-7c34d6ee11b2",
      plateNumber: "RAD 123 A",
      vehicleType: "CAR",
      ownerName: "",
      ownerPhone: "",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.ownerName).toBeUndefined();
      expect(result.data.ownerPhone).toBeUndefined();
    }
  });
});

describe("in-memory storage failure injection", () => {
  it("can fail the next upload and remove deterministically", async () => {
    const storage = new MemoryStorageProvider();
    storage.failNextUpload = true;
    await expect(storage.upload("key", Buffer.from("data"), "image/jpeg"))
      .rejects.toMatchObject({ code: ERROR_CODES.STORAGE_UPLOAD_FAILED.code });
    await storage.upload("key", Buffer.from("data"), "image/jpeg");
    storage.failNextRemove = true;
    await expect(storage.remove(["key"]))
      .rejects.toMatchObject({ code: ERROR_CODES.STORAGE_UNAVAILABLE.code });
    expect(storage.objects.has("key")).toBe(true);
    await storage.remove(["key"]);
    expect(storage.objects.has("key")).toBe(false);
  });
});
