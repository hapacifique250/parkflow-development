import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/index.js";
import { vehiclePhotos } from "@/db/schemas/vehicle-photo.schema.js";
import { parkingSessions } from "@/db/schemas/parking-session.schema.js";
import { AuditService } from "./audit.service.js";
import { storage } from "./storage/index.js";
import { config } from "@/config/env.js";

export const purgeOrphanPhotos = async (): Promise<{ removed: number; examined: number }> => {
  const objects = await storage.listObjects("");
  const cutoff = Date.now() - config.storage.orphanTtlHours * 60 * 60 * 1000;
  const oldObjects = objects.filter((object) => object.createdAt && object.createdAt.getTime() < cutoff);
  const referenced = await db.select({ objectKey: vehiclePhotos.objectKey }).from(vehiclePhotos);
  const referencedKeys = new Set(referenced.map((photo) => photo.objectKey));
  const orphanKeys = oldObjects.filter((object) => !referencedKeys.has(object.key)).map((object) => object.key);
  for (let offset = 0; offset < orphanKeys.length; offset += 100) {
    await storage.remove(orphanKeys.slice(offset, offset + 100));
  }
  return { removed: orphanKeys.length, examined: objects.length };
};

export const purgeExpiredPhotos = async (): Promise<number> => {
  if (config.storage.retentionDays === undefined) return 0;
  const cutoff = new Date(Date.now() - config.storage.retentionDays * 24 * 60 * 60 * 1000);
  const candidates = await db
    .select({ photo: vehiclePhotos, sessionId: parkingSessions.id })
    .from(vehiclePhotos)
    .innerJoin(
      parkingSessions,
      or(
        eq(vehiclePhotos.id, parkingSessions.entryPhotoId),
        eq(vehiclePhotos.id, parkingSessions.exitPhotoId)
      )
    )
    .where(and(
      isNull(vehiclePhotos.deletedAt),
      inArray(parkingSessions.status, ["COMPLETED", "CANCELLED"]),
      lt(parkingSessions.updatedAt, cutoff)
    ));

  let deleted = 0;
  for (const { photo, sessionId } of candidates) {
    await storage.remove([photo.objectKey]);
    await db.transaction(async (tx) => {
      const [updated] = await tx.update(vehiclePhotos)
        .set({ deletedAt: new Date(), deletedReason: "RETENTION_POLICY" })
        .where(and(eq(vehiclePhotos.id, photo.id), isNull(vehiclePhotos.deletedAt)))
        .returning({ id: vehiclePhotos.id });
      if (!updated) return;
      await AuditService.log(tx, {
        organizationId: photo.organizationId,
        action: "PHOTO_DELETED",
        entityType: "VEHICLE_PHOTO",
        entityId: photo.id,
        metadata: { photoId: photo.id, sessionId, objectKey: photo.objectKey },
      });
      deleted += 1;
    });
  }
  return deleted;
};
