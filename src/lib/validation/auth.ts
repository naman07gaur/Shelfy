import { z } from "zod";
import { idSchema } from "./common";
import { PASSWORD_RULES } from "@/config/security";

/** Shared by client forms and server actions. */

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }));

export const passwordSchema = z
  .string()
  .min(PASSWORD_RULES.minLength, { error: `Use at least ${PASSWORD_RULES.minLength} characters.` })
  .max(PASSWORD_RULES.maxLength, { error: `Use ${PASSWORD_RULES.maxLength} characters or fewer.` });

export const nameSchema = z
  .string()
  .trim()
  .min(2, { error: "Tell us your name." })
  .max(60, { error: "Use 60 characters or fewer." })
  .refine((v) => !/[\u0000-\u001f\u007f<>]/.test(v), {
    error: "Use letters, spaces and basic punctuation.",
  });

export const signUpSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  cityId: idSchema.or(z.literal("")).pipe(z.string().min(1, { error: "Choose your city." })),
});

export const logInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "Enter your password." }),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resendVerificationSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string(), token: z.string().min(1).max(512) })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], error: "Passwords don’t match." });

export type FieldErrors = Partial<Record<string, string>>;

/** First error message per field, for inline display. `fallback` names errors on a bare value. */
export function toFieldErrors(error: z.ZodError, fallback = "form"): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? fallback);
    out[key] ??= issue.message;
  }
  return out;
}

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { error: "Enter your current password." }),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], error: "Passwords don’t match." });
