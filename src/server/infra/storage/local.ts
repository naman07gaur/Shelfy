import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isValidStorageKey, publicUrlFor, type StorageAdapter } from "./types";

/**
 * Local disk storage for development and single-server deployments.
 * Files are served by the /media route handler, never from /public.
 */
export class LocalDiskStorage implements StorageAdapter {
  private root: string;
  constructor(
    dir: string,
    private publicUrl?: string,
  ) {
    this.root = path.resolve(dir);
  }

  private resolve(key: string) {
    if (!isValidStorageKey(key)) throw new Error("Invalid storage key");
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  async put(key: string, body: Buffer) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  }

  async get(key: string) {
    try {
      return { body: await readFile(this.resolve(key)), contentType: "image/webp" };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async delete(key: string) {
    await rm(this.resolve(key), { force: true });
  }

  url(key: string) {
    return publicUrlFor(key, this.publicUrl);
  }
}
