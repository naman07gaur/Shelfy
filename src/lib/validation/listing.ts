import { z } from "zod";
import { idSchema } from "./common";
import { CONDITION_KEYS } from "@/server/domain/valuation";

const clean = (allowNewlines: boolean) => (v: string) =>
  v
    .replace(allowNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, "")
    .replace(allowNewlines ? /[ \t]+/g : /\s+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const line = (label: string, max: number, min = 1) =>
  z
    .string()
    .max(max * 2)
    .transform(clean(false))
    .pipe(
      z
        .string()
        .min(min, { error: `Add the ${label}.` })
        .max(max, { error: `Keep the ${label} under ${max} characters.` }),
    );

export const DESCRIPTION_MAX = 2000;
export const MAX_PUBLICATION_YEAR = 2100;

/** Book details (step 2). */
export const listingBookSchema = z.object({
  title: line("title", 200),
  author: line("author", 120),
  categoryId: idSchema.or(z.literal("")).pipe(z.string().min(1, { error: "Choose a category." })),
  edition: z
    .string()
    .max(160)
    .transform(clean(false))
    .pipe(z.string().max(80, { error: "Keep the edition under 80 characters." })),
  publicationYear: z
    .union([z.literal(""), z.coerce.number()])
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .number()
        .int({ error: "Use a year like 2019." })
        .min(1450, { error: "Use a year like 2019." })
        .max(MAX_PUBLICATION_YEAR, { error: "Use a year like 2019." })
        .nullable(),
    ),
});

export const conditionSchema = z.enum(CONDITION_KEYS, { error: "Choose the book’s condition." });

/** MRP in whole rupees, as printed on the book. Range checks come from the active valuation rule. */
export const mrpRupeesSchema = z.coerce
  .number({ error: "Enter the printed price in rupees." })
  .int({ error: "Use whole rupees, like 599." })
  .positive({ error: "Enter the printed price in rupees." });

export const listingInputSchema = listingBookSchema
  .extend({
    condition: conditionSchema,
    mrpRupees: mrpRupeesSchema,
    creditValue: z.number().int({ error: "Pick a value from the slider." }).positive(),
    description: z
      .string()
      .max(DESCRIPTION_MAX * 2)
      .transform(clean(true))
      .pipe(
        z.string().max(DESCRIPTION_MAX, { error: `Keep it under ${DESCRIPTION_MAX} characters.` }),
      ),
    imageIds: z
      .array(idSchema)
      .min(1, { error: "Add at least one photo of the book." })
      .max(32)
      .refine((ids) => new Set(ids).size === ids.length, {
        error: "Each photo can only be used once.",
      }),
    areaId: idSchema
      .or(z.literal(""))
      .pipe(z.string().min(1, { error: "Choose where the book is." })),
    allowsMeetup: z.boolean(),
    allowsShipping: z.boolean(),
  })
  .refine((v) => v.allowsMeetup || v.allowsShipping, {
    path: ["allowsMeetup"],
    error: "Choose at least one way to hand the book over.",
  });

export type ListingInput = z.output<typeof listingInputSchema>;
