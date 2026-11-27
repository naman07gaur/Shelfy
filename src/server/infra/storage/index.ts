import "server-only";
import { env } from "@/config/env";
import { LocalDiskStorage } from "./local";
import { S3Storage } from "./s3";
import type { StorageAdapter } from "./types";

export { isValidStorageKey } from "./types";
export type { StorageAdapter } from "./types";

const globalForStorage = globalThis as unknown as { shelfyStorage?: StorageAdapter };

function create(): StorageAdapter {
  if (env.STORAGE_DRIVER === "s3") {
    return new S3Storage({
      bucket: env.S3_BUCKET!,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      publicUrl: env.STORAGE_PUBLIC_URL,
    });
  }
  return new LocalDiskStorage(env.STORAGE_LOCAL_DIR, env.STORAGE_PUBLIC_URL);
}

export const storage: StorageAdapter = globalForStorage.shelfyStorage ?? create();
if (env.NODE_ENV !== "production") globalForStorage.shelfyStorage = storage;
