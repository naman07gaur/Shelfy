import { z } from "zod";
import { idSchema } from "./common";

const clean = (v: string) =>
  v
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export const requestExchangeSchema = z.object({
  listingId: idSchema,
  method: z.enum(["MEETUP", "SHIPPING"], { error: "Choose how you’d like to get the book." }),
  note: z
    .string()
    .max(1000)
    .optional()
    .default("")
    .transform(clean)
    .pipe(z.string().max(500, { error: "Keep your note under 500 characters." })),
});

export const proposeSwapSchema = z.object({
  myListingId: idSchema,
  theirListingId: idSchema,
});

export const reasonSchema = (label: string, max: number) =>
  z
    .string()
    .max(max * 2)
    .transform(clean)
    .pipe(
      z
        .string()
        .min(3, { error: `Tell us ${label}.` })
        .max(max, { error: `Keep it under ${max} characters.` }),
    );

export const cancelSchema = z.object({
  exchangeId: idSchema,
  reason: reasonSchema("why", 500),
});
export const disputeSchema = z.object({
  exchangeId: idSchema,
  reason: reasonSchema("what happened", 1000),
});
