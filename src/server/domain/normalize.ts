/**
 * Matching keys for canonical books — docs/DATABASE_SCHEMA.md "Normalization". Pure.
 * "The Alchemist: A Fable" by "Coelho, Paulo" and "the alchemist" by "Paulo Coelho"
 * produce the same keys.
 */

function base(s: string) {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ");
}

export function titleKey(title: string): string {
  return base(title)
    .split(/[:;(]| - | — /)[0]!
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a|an) /, "")
    .trim();
}

export function authorKey(author: string): string {
  let s = base(author);
  // "Clear, James" → "James Clear"
  const parts = s.split(",");
  if (parts.length === 2 && parts[1]!.trim()) s = `${parts[1]} ${parts[0]}`;
  const tokens = s
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  // Runs of single letters are initials: "j k rowling" / "j.k. rowling" → "jk rowling".
  const merged: string[] = [];
  let run = "";
  for (const t of tokens) {
    if (t.length === 1) run += t;
    else {
      if (run) merged.push(run);
      run = "";
      merged.push(t);
    }
  }
  if (run) merged.push(run);
  return merged.sort().join(" ");
}

/** Collapses whitespace in user-entered titles/authors for display. */
export function tidy(s: string) {
  return s.replace(/\s+/g, " ").trim();
}
