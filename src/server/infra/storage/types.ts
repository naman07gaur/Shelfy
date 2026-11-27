/** Keys look like `listings/<userId>/<random>-m.webp`: lower-case segments, `.webp` only. */
const KEY_PATTERN = /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.webp$/;

export function isValidStorageKey(key: string) {
  return KEY_PATTERN.test(key) && !key.includes("..");
}

export interface StorageAdapter {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
  /** Public URL for a stored object. */
  url(key: string): string;
}

export function publicUrlFor(key: string, base?: string) {
  return base ? `${base.replace(/\/$/, "")}/${key}` : `/media/${key}`;
}
