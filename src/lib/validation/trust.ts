import { z } from "zod";
import { idSchema } from "./common";

const text = (max: number) =>
  z
    .string()
    .max(max * 2)
    .optional()
    .default("")
    .transform((v) =>
      v
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    )
    .pipe(z.string().max(max, { error: `Keep it under ${max} characters.` }));

export const reviewSchema = z.object({
  exchangeId: idSchema,
  rating: z.coerce
    .number()
    .int()
    .min(1, { error: "Choose 1 to 5 stars." })
    .max(5, { error: "Choose 1 to 5 stars." }),
  body: text(1000),
});

export const REPORT_REASONS = {
  LISTING: ["MISLEADING", "PROHIBITED_ITEM", "INAPPROPRIATE", "SPAM", "OTHER"],
  USER: ["HARASSMENT", "SCAM", "NO_SHOW", "SPAM", "OTHER"],
  MESSAGE: ["HARASSMENT", "SCAM", "INAPPROPRIATE", "SPAM", "OTHER"],
  REVIEW: ["INAPPROPRIATE", "HARASSMENT", "MISLEADING", "OTHER"],
} as const;

export const REASON_LABELS: Record<string, string> = {
  SPAM: "Spam",
  INAPPROPRIATE: "Inappropriate or offensive",
  MISLEADING: "Misleading or inaccurate",
  PROHIBITED_ITEM: "Not a book, or not allowed",
  HARASSMENT: "Harassment or abuse",
  SCAM: "Scam or asking for money",
  NO_SHOW: "Didn’t show up",
  NOT_AS_DESCRIBED: "Not as described",
  OTHER: "Something else",
};

export const reportSchema = z
  .object({
    type: z.enum(["LISTING", "USER", "MESSAGE", "REVIEW"]),
    targetId: idSchema,
    reason: z.enum([
      "SPAM",
      "INAPPROPRIATE",
      "MISLEADING",
      "PROHIBITED_ITEM",
      "HARASSMENT",
      "SCAM",
      "NO_SHOW",
      "OTHER",
    ]),
    details: text(1000),
  })
  .refine((v) => (REPORT_REASONS[v.type] as readonly string[]).includes(v.reason), {
    path: ["reason"],
    error: "Choose a reason from the list.",
  })
  .refine((v) => v.reason !== "OTHER" || v.details.length >= 5, {
    path: ["details"],
    error: "Tell us a little about what happened.",
  });
export type ReportInput = z.output<typeof reportSchema>;

export const reasonText = z
  .string()
  .max(2000)
  .transform((v) => v.trim())
  .pipe(z.string().min(3, { error: "Give a reason (it’s kept in the audit log)." }).max(1000));
