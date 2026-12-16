export interface StorageObject {
  key: string;
  createdAt: Date | null;
}

export interface StoragePort {
  upload(key: string, buffer: Buffer, contentType: string): Promise<void>;
  createSignedUrl(key: string, ttlSeconds: number): Promise<string>;
  createSignedUrls(keys: string[], ttlSeconds: number): Promise<Map<string, string>>;
  remove(keys: string[]): Promise<void>;
  listObjects(prefix: string): Promise<StorageObject[]>;
}
