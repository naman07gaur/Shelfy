/**
 * Deterministic cover tone for typographic covers: the same book always gets the same colour.
 * `light` tones need dark text. Every tone/text pair meets WCAG AA (4.5:1).
 */
export const COVER_TONES = [
  { name: "sage", bg: "#526B55", light: false },
  { name: "clay", bg: "#C98F6B", light: true },
  { name: "ink", bg: "#2F332C", light: false },
  { name: "oxblood", bg: "#6E3B36", light: false },
  { name: "ochre", bg: "#C89B4A", light: true },
  { name: "slate", bg: "#4E5D63", light: false },
  { name: "rose", bg: "#C9A39A", light: true },
  { name: "moss", bg: "#5E6B45", light: false },
  { name: "bone", bg: "#E9E2D3", light: true },
] as const;

export type CoverTone = (typeof COVER_TONES)[number];

/** FNV-1a 32-bit — tiny, stable across runtimes. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function coverToneFor(seed: string): CoverTone {
  return COVER_TONES[hash(seed) % COVER_TONES.length];
}
