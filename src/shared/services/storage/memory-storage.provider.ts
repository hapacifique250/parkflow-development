import { randomUUID } from "node:crypto";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { StorageObject, StoragePort } from "./storage.port.js";

export class MemoryStorageProvider implements StoragePort {
  readonly objects = new Map<string, { buffer: Buffer; contentType: string; createdAt: Date }>();
  failNextUpload = false;
  failNextRemove = false;

  async upload(key: string, buffer: Buffer, contentType: string): Promise<void> {
    if (this.failNextUpload) {
      this.failNextUpload = false;
      throw new AppError(ERROR_CODES.STORAGE_UPLOAD_FAILED);
    }
    if (this.objects.has(key)) throw new AppError(ERROR_CODES.STORAGE_UPLOAD_FAILED);
    this.objects.set(key, { buffer: Buffer.from(buffer), contentType, createdAt: new Date() });
  }

  async createSignedUrl(key: string, ttlSeconds: number): Promise<string> {
    if (!this.objects.has(key)) throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    return `memory://vehicle-photos/${encodeURIComponent(key)}?expires=${Date.now() + ttlSeconds * 1000}&token=${randomUUID()}`;
  }

  async createSignedUrls(keys: string[], ttlSeconds: number): Promise<Map<string, string>> {
    const urls = await Promise.all(keys.map(async (key) => [key, await this.createSignedUrl(key, ttlSeconds)] as const));
    return new Map(urls);
  }

  async remove(keys: string[]): Promise<void> {
    if (this.failNextRemove) {
      this.failNextRemove = false;
      throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    }
    for (const key of keys) this.objects.delete(key);
  }

  async listObjects(prefix: string): Promise<StorageObject[]> {
    return [...this.objects.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, object]) => ({ key, createdAt: object.createdAt }));
  }
}
