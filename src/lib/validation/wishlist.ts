import { z } from "zod";
import { idSchema } from "./common";

const text = (label: string, max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((v) =>
      v
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .pipe(z.string().max(max, { error: `Keep the ${label} under ${max} characters.` }));

/** Either a known book from the typeahead, or a free-text title (author optional). */
export const addWishSchema = z.union([
  z.object({ bookId: idSchema }),
  z.object({
    title: text("title", 200).pipe(z.string().min(1, { error: "Which book are you looking for?" })),
    author: text("author", 120).optional().default(""),
  }),
]);
export type AddWishInput = z.output<typeof addWishSchema>;
