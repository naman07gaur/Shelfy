import { z } from "zod";
import { idSchema } from "./common";

export const MESSAGE_MAX = 2000;

export const messageSchema = z.object({
  exchangeId: idSchema,
  body: z
    .string()
    .max(MESSAGE_MAX * 2)
    .transform((v) =>
      v
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
        .replace(/\n{4,}/g, "\n\n\n")
        .trim(),
    )
    .pipe(
      z
        .string()
        .min(1, { error: "Write a message first." })
        .max(MESSAGE_MAX, { error: `Keep it under ${MESSAGE_MAX} characters.` }),
    ),
});

const line = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((v) =>
      v
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .pipe(z.string().max(max, { error: `Keep it under ${max} characters.` }));

/** Meetup: a public place (+ optional time). Shipping: a note on how and who pays. */
export const meetupPlanSchema = z
  .object({
    exchangeId: idSchema,
    method: z.enum(["MEETUP", "SHIPPING"]),
    publicPlace: line(200).optional().default(""),
    /** ISO date-time from <input type="datetime-local"> (local, no zone) or empty. */
    proposedTime: z.string().max(40).optional().default(""),
    shippingNote: z
      .string()
      .max(1000)
      .optional()
      .default("")
      .transform((v) => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim())
      .pipe(z.string().max(500, { error: "Keep it under 500 characters." })),
  })
  .superRefine((v, ctx) => {
    if (v.method === "MEETUP" && v.publicPlace.length < 3)
      ctx.addIssue({
        code: "custom",
        path: ["publicPlace"],
        message: "Suggest a public place, like a café or a metro station.",
      });
    if (v.method === "SHIPPING" && v.shippingNote.length < 3)
      ctx.addIssue({
        code: "custom",
        path: ["shippingNote"],
        message: "Say how it’ll be shipped and who covers the cost.",
      });
    if (v.proposedTime && Number.isNaN(Date.parse(v.proposedTime)))
      ctx.addIssue({ code: "custom", path: ["proposedTime"], message: "Pick a date and time." });
  });
export type MeetupPlanInput = z.output<typeof meetupPlanSchema>;
