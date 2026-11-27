"use client";

import { useState, useTransition } from "react";
import type { z } from "zod";
import { toFieldErrors, type FieldErrors } from "@/lib/validation/auth";

type ServerResult =
  { ok: true } | { ok: false; error: { message: string; fieldErrors?: FieldErrors } };

/**
 * Form state shared by the auth/profile forms:
 * - validates FormData against the same zod schema the server uses,
 * - re-validates a field on blur once it has shown an error,
 * - runs the server action in a transition and shows its field/form errors.
 */
export function useValidatedForm<S extends z.ZodType>(schema: S) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function parse(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form));
    const result = schema.safeParse(data);
    setErrors(result.success ? {} : toFieldErrors(result.error));
    return result;
  }

  function focusFirstInvalid(form: HTMLFormElement) {
    requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
  }

  return {
    errors,
    formError,
    pending,
    onBlur(e: React.FocusEvent<HTMLFormElement>) {
      const t = e.target;
      const name =
        t instanceof HTMLInputElement ||
        t instanceof HTMLSelectElement ||
        t instanceof HTMLTextAreaElement
          ? t.name
          : "";
      if (name && errors[name]) parse(e.currentTarget);
    },
    /** Applies a server result's errors. Returns true when the result was ok. */
    applyResult(result: ServerResult, form?: HTMLFormElement | null) {
      if (result.ok) {
        setFormError(null);
        return true;
      }
      const fe = result.error.fieldErrors ?? {};
      setErrors(fe);
      setFormError(Object.keys(fe).length ? null : result.error.message);
      if (form) focusFirstInvalid(form);
      return false;
    },
    handleSubmit(onValid: (data: z.output<S>, form: HTMLFormElement) => void | Promise<void>) {
      return (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget;
        const result = parse(form);
        if (!result.success) {
          focusFirstInvalid(form);
          return;
        }
        setFormError(null);
        startTransition(async () => {
          await onValid(result.data, form);
        });
      };
    },
  };
}
