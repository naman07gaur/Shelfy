"use client";

import Link from "next/link";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { PasswordInput } from "./password-input";
import { useValidatedForm } from "./use-validated-form";
import {
  forgotPasswordSchema,
  logInSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  signUpSchema,
} from "@/lib/validation/auth";
import {
  logInAction,
  requestPasswordResetAction,
  resendVerificationAction,
  resetPasswordAction,
  signUpAction,
} from "@/server/actions/auth";
import type { CityOption } from "@/server/services/locations";

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Callout tone="brick" role="alert">
      {message}
    </Callout>
  );
}

/** "Check your inbox" panel shown after sign-up or an unverified log-in. */
export function CheckInbox({ email, intro }: { email: string; intro?: React.ReactNode }) {
  return (
    <div className="space-y-5" role="status">
      <span className="grid size-12 place-items-center rounded-full bg-sage-tint text-sage">
        <MailCheck className="size-6" strokeWidth={1.6} />
      </span>
      <div className="space-y-2">
        <h2 className="type-h3">Check your inbox</h2>
        <p className="text-ink-2">
          {intro ?? "We’ve sent a confirmation link to"}{" "}
          <strong className="font-medium break-all text-ink">{email}</strong>. It works for 24
          hours. Once you confirm, you’ll be signed in.
        </p>
      </div>
      <ResendVerification email={email} />
    </div>
  );
}

function ResendVerification({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "pending" | "sent" | string>("idle");
  return (
    <div className="space-y-3 border-t border-line pt-5 text-sm text-ink-2">
      <p>
        No email? Check spam, or{" "}
        <Button
          variant="link"
          size="sm"
          className="text-sm"
          disabled={state === "pending"}
          onClick={async () => {
            setState("pending");
            const r = await resendVerificationAction({ email });
            setState(r.ok ? "sent" : r.error.message);
          }}
        >
          send it again
        </Button>
        .
      </p>
      {state === "sent" && <p role="status">Sent. It can take a minute to arrive.</p>}
      {state !== "idle" && state !== "pending" && state !== "sent" && (
        <p role="alert" className="text-brick">
          {state}
        </p>
      )}
    </div>
  );
}

export function LogInForm({ next }: { next?: string | null }) {
  const f = useValidatedForm(logInSchema);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  if (unverifiedEmail)
    return (
      <CheckInbox
        email={unverifiedEmail}
        intro="Confirm your email first. We’ve sent a fresh link to"
      />
    );

  return (
    <form
      noValidate
      onSubmit={f.handleSubmit(async (data, form) => {
        const result = await logInAction(data, next);
        // On success the action redirects, so we only get here with an error or "unverified".
        if (f.applyResult(result, form) && result.ok) setUnverifiedEmail(result.data.email);
      })}
      onBlur={f.onBlur}
      className="space-y-5"
    >
      <Field id="email" label="Email" error={f.errors.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" inputMode="email" />}
      </Field>
      <Field id="password" label="Password" error={f.errors.password}>
        {(a) => <PasswordInput {...a} name="password" autoComplete="current-password" />}
      </Field>
      <div className="-mt-2 text-right">
        <Link
          href="/forgot-password"
          className="text-sm text-sage underline-offset-4 hover:underline"
        >
          Forgot password?
        </Link>
      </div>
      <FormError message={f.formError} />
      <Button type="submit" size="lg" className="w-full" disabled={f.pending}>
        {f.pending ? "Logging in…" : "Log in"}
      </Button>
    </form>
  );
}

export function SignUpForm({ cities }: { cities: CityOption[] }) {
  const f = useValidatedForm(signUpSchema);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) return <CheckInbox email={sentTo} />;

  return (
    <form
      noValidate
      onSubmit={f.handleSubmit(async (data, form) => {
        const result = await signUpAction(data);
        if (f.applyResult(result, form) && result.ok) setSentTo(result.data.email);
      })}
      onBlur={f.onBlur}
      className="space-y-5"
    >
      <Field id="name" label="Your name" error={f.errors.name}>
        {(a) => <Input {...a} name="name" autoComplete="name" />}
      </Field>
      <Field id="email" label="Email" error={f.errors.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" inputMode="email" />}
      </Field>
      <Field id="password" label="Password" hint="At least 8 characters." error={f.errors.password}>
        {(a) => <PasswordInput {...a} name="password" autoComplete="new-password" />}
      </Field>
      <Field
        id="cityId"
        label="City"
        hint="Used to show books near you. You’ll pick your neighbourhood next. We never ask for an address."
        error={f.errors.cityId}
      >
        {(a) => (
          <Select {...a} name="cityId" defaultValue="">
            <option value="" disabled>
              Choose your city
            </option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <FormError message={f.formError} />
      <Button type="submit" size="lg" className="w-full" disabled={f.pending}>
        {f.pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-center text-xs leading-relaxed text-ink-2">
        By joining you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/guidelines" className="underline underline-offset-2">
          Community guidelines
        </Link>
        .
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const f = useValidatedForm(forgotPasswordSchema);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo)
    return (
      <Callout tone="sage" role="status" className="space-y-2">
        <p>
          If there’s a Shelfy account for{" "}
          <strong className="font-medium break-all">{sentTo}</strong>, we’ve sent a link to reset
          its password. The link works for one hour.
        </p>
        <p>
          <Link href="/login" className="font-medium text-sage underline-offset-4 hover:underline">
            Back to log in
          </Link>
        </p>
      </Callout>
    );

  return (
    <form
      noValidate
      onSubmit={f.handleSubmit(async (data, form) => {
        const result = await requestPasswordResetAction(data);
        if (f.applyResult(result, form)) setSentTo(data.email);
      })}
      onBlur={f.onBlur}
      className="space-y-5"
    >
      <Field id="email" label="Email" error={f.errors.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" inputMode="email" />}
      </Field>
      <FormError message={f.formError} />
      <Button type="submit" size="lg" className="w-full" disabled={f.pending}>
        {f.pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const f = useValidatedForm(resetPasswordSchema);
  return (
    <form
      noValidate
      onSubmit={f.handleSubmit(async (data, form) => {
        f.applyResult(await resetPasswordAction(data), form);
      })}
      onBlur={f.onBlur}
      className="space-y-5"
    >
      <input type="hidden" name="token" value={token} />
      <Field
        id="password"
        label="New password"
        hint="At least 8 characters."
        error={f.errors.password}
      >
        {(a) => <PasswordInput {...a} name="password" autoComplete="new-password" />}
      </Field>
      <Field id="confirm" label="Confirm new password" error={f.errors.confirm}>
        {(a) => <PasswordInput {...a} name="confirm" autoComplete="new-password" />}
      </Field>
      {f.formError && (
        <Callout tone="brick" role="alert">
          {f.formError}{" "}
          <Link href="/forgot-password" className="font-medium underline underline-offset-2">
            Get a new link
          </Link>
        </Callout>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={f.pending}>
        {f.pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}

export function ResendVerificationForm() {
  const f = useValidatedForm(resendVerificationSchema);
  const [sentTo, setSentTo] = useState<string | null>(null);
  if (sentTo)
    return (
      <CheckInbox
        email={sentTo}
        intro="If that address needs confirming, we’ve sent a new link to"
      />
    );
  return (
    <form
      noValidate
      onSubmit={f.handleSubmit(async (data, form) => {
        if (f.applyResult(await resendVerificationAction(data), form)) setSentTo(data.email);
      })}
      onBlur={f.onBlur}
      className="space-y-5"
    >
      <Field id="email" label="Email" error={f.errors.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" inputMode="email" />}
      </Field>
      <FormError message={f.formError} />
      <Button type="submit" size="lg" className="w-full" disabled={f.pending}>
        {f.pending ? "Sending…" : "Send a new link"}
      </Button>
    </form>
  );
}
