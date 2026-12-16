import { config } from "@/config/env.js";
import { MemoryStorageProvider } from "./memory-storage.provider.js";
import { SupabaseStorageProvider } from "./supabase-storage.provider.js";
import type { StoragePort } from "./storage.port.js";

const provider: StoragePort = config.storage.provider === "memory"
  ? new MemoryStorageProvider()
  : new SupabaseStorageProvider();

export const storage: StoragePort = provider;
export const memoryStorage = provider instanceof MemoryStorageProvider ? provider : undefined;
export type { StoragePort, StorageObject } from "./storage.port.js";
