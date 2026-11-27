/** Book condition scale — docs/PRODUCT_SPEC.md §4.3. Mirrors the Prisma enum added in Phase 3. */
export const CONDITIONS = [
  {
    value: "LIKE_NEW",
    label: "Like New",
    level: 5,
    description: "Read once or never. No marks, creases, or spine wear.",
  },
  {
    value: "VERY_GOOD",
    label: "Very Good",
    level: 4,
    description: "Lightly read. Minor shelf wear; no writing or loose pages.",
  },
  {
    value: "GOOD",
    label: "Good",
    level: 3,
    description: "Clearly read. Some spine creasing or cover wear; text fully intact.",
  },
  {
    value: "ACCEPTABLE",
    label: "Acceptable",
    level: 2,
    description:
      "Well-loved. Noticeable wear, possible highlighting or notes; complete and readable.",
  },
  {
    value: "POOR",
    label: "Poor",
    level: 1,
    description: "Heavy wear, stains, or damage, but all pages present and readable.",
  },
] as const;

export type BookCondition = (typeof CONDITIONS)[number]["value"];

export function getCondition(value: BookCondition) {
  const c = CONDITIONS.find((c) => c.value === value);
  if (!c) throw new Error(`Unknown condition: ${value}`);
  return c;
}
