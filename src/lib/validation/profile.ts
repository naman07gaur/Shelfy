import { z } from "zod";
import { idSchema } from "./common";
import { HANDLE_PATTERN, RESERVED_HANDLES } from "@/server/domain/handle";
import { nameSchema } from "./auth";

/** Removes control characters (except newlines in bios) and trims. */
const cleanText = (allowNewlines: boolean) => (v: string) =>
  v
    .replace(allowNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export const BIO_MAX = 280;
export const GENRES_MAX = 8;

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, { error: "Use at least 3 characters." })
  .max(30, { error: "Use 30 characters or fewer." })
  .regex(HANDLE_PATTERN, {
    error: "Use letters, numbers and single hyphens (not at the start or end).",
  })
  .refine((v) => !RESERVED_HANDLES.has(v), { error: "That handle is reserved. Try another." });

const idList = z.array(idSchema).max(GENRES_MAX, {
  error: `Pick up to ${GENRES_MAX}.`,
});

const optionalId = idSchema
  .or(z.literal(""))
  .optional()
  .transform((v) => (v ? v : null));

export const onboardingGenresSchema = z.object({ genreIds: idList });

export const onboardingLocationSchema = z.object({
  cityId: idSchema.or(z.literal("")).pipe(z.string().min(1, { error: "Choose your city." })),
  areaId: optionalId,
});

export const profileUpdateSchema = z.object({
  name: nameSchema,
  handle: handleSchema,
  bio: z
    .string()
    .max(BIO_MAX * 2)
    .transform(cleanText(true))
    .pipe(z.string().max(BIO_MAX, { error: `Keep it under ${BIO_MAX} characters.` })),
  cityId: idSchema.or(z.literal("")).pipe(z.string().min(1, { error: "Choose your city." })),
  areaId: optionalId,
  genreIds: idList,
});

export type ProfileUpdateInput = z.output<typeof profileUpdateSchema>;
