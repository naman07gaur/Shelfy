/**
 * Public profile handles: /u/<handle>. Pure functions, no I/O.
 * Format (also enforced by a DB CHECK): 3–30 chars, a-z 0-9 and single inner hyphens.
 */

export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,29}$/;

/** Words a handle can't be, so profile URLs never look official or collide with app pages. */
export const RESERVED_HANDLES = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "help",
  "me",
  "mod",
  "moderator",
  "new",
  "official",
  "root",
  "settings",
  "shelfy",
  "staff",
  "support",
  "system",
  "team",
  "user",
  "users",
]);

export function isValidHandle(handle: string) {
  return HANDLE_PATTERN.test(handle) && !RESERVED_HANDLES.has(handle);
}

/** "Ananya R. Iyer" → "ananya-r-iyer"; non-Latin names fall back to "reader". */
export function handleBaseFromName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "");
  if (base.length < 3 || RESERVED_HANDLES.has(base)) return "reader";
  return base;
}

/** Candidate handles in the order we try them: base, then base-<4 random chars>. */
export function handleCandidates(name: string, random: () => string, attempts = 6): string[] {
  const base = handleBaseFromName(name);
  const out = [base];
  for (let i = 1; i < attempts; i++) out.push(`${base}-${random()}`);
  return out.filter(isValidHandle);
}
