const intIN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Credits are always whole numbers. Throws on non-integers to surface bugs early. */
export function formatCredits(credits: number): string {
  if (!Number.isInteger(credits)) throw new Error(`Credits must be an integer, got ${credits}`);
  return intIN.format(credits);
}

/** ₹ amounts are stored in paise (integers). */
export function formatRupees(paise: number): string {
  if (!Number.isInteger(paise)) throw new Error(`Paise must be an integer, got ${paise}`);
  const rupees = paise / 100;
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees)}`;
}

/**
 * Deliberately coarse distance, so exact locations can't be inferred.
 * < 2 km → "< 2 km"; < 10 km → nearest km; otherwise nearest 5 km.
 */
export function formatDistance(km: number | null | undefined): string | null {
  if (km == null || !Number.isFinite(km) || km < 0) return null;
  if (km < 2) return "< 2 km";
  if (km < 10) return `~${Math.round(km)} km`;
  return `~${Math.round(km / 5) * 5} km`;
}

/** First name only, for public-facing "From Aanya's shelf" lines. */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

/** English possessive: "Aanya's", "James'". */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}’` : `${name}’s`;
}

/** Public display name: first name + last initial ("Ananya Rao Iyer" → "Ananya I."). */
export function publicName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? fullName;
  const last = parts[parts.length - 1]!;
  return `${parts[0]} ${last[0]!.toUpperCase()}.`;
}

/** Up to two initials for avatar placeholders. */
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0]![0], parts[parts.length - 1]![0]] : [parts[0]?.[0]];
  return letters.filter(Boolean).join("").toUpperCase() || "?";
}
