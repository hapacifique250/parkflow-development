import { createClient } from "@supabase/supabase-js";
import { config } from "../src/config/env.js";

const client = createClient(config.storage.supabaseUrl!, config.storage.supabaseServiceRoleKey!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ensureBucket = async (): Promise<void> => {
  const { data, error } = await client.storage.getBucket(config.storage.bucket);
  if (!error && data) {
    console.log(`Storage bucket "${config.storage.bucket}" already exists.`);
    return;
  }
  if (error && error.statusCode !== "404") {
    console.error(`Could not inspect storage bucket (status: ${error.statusCode ?? "unknown"}).`);
    throw new Error("Storage bucket inspection failed.");
  }
  // No storage RLS policies are needed because only the server-side service role accesses this bucket.
  const { error: createError } = await client.storage.createBucket(config.storage.bucket, {
    public: false,
    fileSizeLimit: config.storage.maxBytes,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });
  if (createError) {
    console.error(`Could not create storage bucket (status: ${createError.statusCode ?? "unknown"}).`);
    throw new Error("Storage bucket creation failed.");
  }
  console.log(`Created private storage bucket "${config.storage.bucket}".`);
};

ensureBucket().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Storage bucket setup failed.");
  process.exitCode = 1;
});
