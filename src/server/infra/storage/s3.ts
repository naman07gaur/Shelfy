import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { isValidStorageKey, publicUrlFor, type StorageAdapter } from "./types";

export type S3Options = {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  publicUrl?: string;
};

/**
 * Any S3-compatible store: AWS S3, Cloudflare R2, Backblaze B2, SeaweedFS/MinIO locally.
 * Objects are written with long-lived immutable caching (keys are random, never reused).
 */
export class S3Storage implements StorageAdapter {
  private client: S3Client;
  constructor(private opts: S3Options) {
    this.client = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: opts.forcePathStyle,
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  }

  private check(key: string) {
    if (!isValidStorageKey(key)) throw new Error("Invalid storage key");
  }

  async put(key: string, body: Buffer, contentType: string) {
    this.check(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.opts.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }

  async get(key: string) {
    this.check(key);
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.opts.bucket, Key: key }),
      );
      const bytes = await res.Body!.transformToByteArray();
      return { body: Buffer.from(bytes), contentType: res.ContentType ?? "image/webp" };
    } catch (e) {
      if (e instanceof NoSuchKey || (e as { name?: string }).name === "NoSuchKey") return null;
      throw e;
    }
  }

  async delete(key: string) {
    this.check(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.opts.bucket, Key: key }));
  }

  url(key: string) {
    return publicUrlFor(key, this.opts.publicUrl);
  }
}
