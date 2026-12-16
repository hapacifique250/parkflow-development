import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "@/config/env.js";
import { AppError } from "@/utils/errors/AppError.js";
import { ERROR_CODES } from "@/utils/errors/errorCodes.js";
import type { StorageObject, StoragePort } from "./storage.port.js";

export class SupabaseStorageProvider implements StoragePort {
  private readonly client: SupabaseClient;

  constructor(url = config.storage.supabaseUrl, serviceRoleKey = config.storage.supabaseServiceRoleKey) {
    if (!url || !serviceRoleKey) throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async upload(key: string, buffer: Buffer, contentType: string): Promise<void> {
    const { error } = await this.client.storage.from(config.storage.bucket).upload(key, buffer, {
      contentType,
      upsert: false,
      cacheControl: "private, max-age=0",
    });
    if (error) {
      this.logFailure("upload", error);
      throw new AppError(ERROR_CODES.STORAGE_UPLOAD_FAILED);
    }
  }

  async createSignedUrl(key: string, ttlSeconds: number): Promise<string> {
    const { data, error } = await this.client.storage.from(config.storage.bucket).createSignedUrl(key, ttlSeconds);
    if (error || !data?.signedUrl) {
      this.logFailure("createSignedUrl", error);
      throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    }
    return data.signedUrl;
  }

  async createSignedUrls(keys: string[], ttlSeconds: number): Promise<Map<string, string>> {
    if (keys.length === 0) return new Map();
    const { data, error } = await this.client.storage.from(config.storage.bucket).createSignedUrls(keys, ttlSeconds);
    if (error || !data) {
      this.logFailure("createSignedUrls", error);
      throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    }
    const result = new Map<string, string>();
    for (const [index, item] of data.entries()) {
      if (!item.signedUrl) {
        this.logFailure("createSignedUrls", item.error);
        throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
      }
      result.set(keys[index], item.signedUrl);
    }
    return result;
  }

  async remove(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const { error } = await this.client.storage.from(config.storage.bucket).remove(keys);
    if (error) {
      this.logFailure("remove", error);
      throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
    }
  }

  async listObjects(prefix: string): Promise<StorageObject[]> {
    const objects: StorageObject[] = [];
    const visit = async (path: string): Promise<void> => {
      let offset = 0;
      while (true) {
        const { data, error } = await this.client.storage.from(config.storage.bucket).list(path, {
          limit: 1000,
          offset,
          sortBy: { column: "name", order: "asc" },
        });
        if (error) {
          this.logFailure("list", error);
          throw new AppError(ERROR_CODES.STORAGE_UNAVAILABLE);
        }
        const items = data ?? [];
        for (const item of items) {
          const key = path ? `${path}/${item.name}` : item.name;
          if (item.id === null) await visit(key);
          else objects.push({ key, createdAt: item.created_at ? new Date(item.created_at) : null });
        }
        if (items.length < 1000) break;
        offset += items.length;
      }
    };
    await visit(prefix.replace(/\/+$/, ""));
    return objects;
  }

  private logFailure(operation: string, error: unknown): void {
    const code = error && typeof error === "object" && "statusCode" in error
      ? String(error.statusCode)
      : "unknown";
    console.error(`Supabase Storage ${operation} failed (status: ${code}).`);
  }
}
