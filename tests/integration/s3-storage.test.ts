import { beforeAll, describe, expect, it } from "vitest";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { S3Storage } from "@/server/infra/storage/s3";

/**
 * Exercises the S3 driver against the SeaweedFS container from docker compose
 * (`docker compose up -d s3`). Skipped when it isn't running.
 */
const endpoint = process.env.TEST_S3_ENDPOINT ?? "http://localhost:8333";
const creds = { accessKeyId: "dev", secretAccessKey: "dev" };
const bucket = "shelfy-test";

const reachable = await fetch(endpoint)
  .then(() => true)
  .catch(() => false);

describe.skipIf(!reachable)("S3 storage driver", () => {
  let storage: S3Storage;

  beforeAll(async () => {
    const client = new S3Client({
      region: "us-east-1",
      endpoint,
      forcePathStyle: true,
      credentials: creds,
    });
    await client.send(new CreateBucketCommand({ Bucket: bucket })).catch(() => {});
    storage = new S3Storage({
      bucket,
      region: "us-east-1",
      endpoint,
      forcePathStyle: true,
      ...creds,
    });
  });

  it("puts, gets and deletes objects", async () => {
    const key = `test/${Date.now()}-x.webp`;
    await storage.put(key, Buffer.from("hello"), "image/webp");
    const got = await storage.get(key);
    expect(got?.body.toString()).toBe("hello");
    expect(got?.contentType).toBe("image/webp");
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });

  it("refuses unsafe keys before calling S3", async () => {
    await expect(
      storage.put("../etc/passwd.webp", Buffer.from(""), "image/webp"),
    ).rejects.toThrow();
    await expect(storage.put("a/b.svg", Buffer.from(""), "image/svg+xml")).rejects.toThrow();
  });

  it("builds media or CDN URLs", () => {
    expect(storage.url("listings/a/b-l.webp")).toBe("/media/listings/a/b-l.webp");
    const cdn = new S3Storage({
      bucket,
      region: "auto",
      ...creds,
      publicUrl: "https://img.example.com/",
    });
    expect(cdn.url("listings/a/b-l.webp")).toBe("https://img.example.com/listings/a/b-l.webp");
  });
});
