"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/auth/password-input";
import { useValidatedForm } from "@/components/auth/use-validated-form";
import { changePasswordSchema } from "@/lib/validation/auth";
import {
  changePasswordAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
} from "@/server/actions/profile";

export function ChangePasswordForm() {
  const f = useValidatedForm(changePasswordSchema);
  return (
    <form
      noValidate
      onBlur={f.onBlur}
      className="max-w-md space-y-5"
      onSubmit={f.handleSubmit(async (data, form) => {
        if (f.applyResult(await changePasswordAction(data), form)) {
          form.reset();
          toast.success("Password changed. Other devices were signed out.");
        }
      })}
    >
      <Field id="currentPassword" label="Current password" error={f.errors.currentPassword}>
        {(a) => <PasswordInput {...a} name="currentPassword" autoComplete="current-password" />}
      </Field>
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
          {f.formError}
        </Callout>
      )}
      <Button type="submit" variant="quiet" disabled={f.pending}>
        {f.pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

export type DeviceRow = {
  id: string;
  label: string;
  lastActive: string;
  current: boolean;
};

export function DeviceList({ devices }: { devices: DeviceRow[] }) {
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const router = useRouter();
  const others = devices.filter((d) => !d.current).length;

  return (
    <div className="space-y-5">
      <ul className="divide-y divide-line rounded-card border border-line bg-card">
        {devices.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <p className="font-medium">
                {d.label}
                {d.current && (
                  <span className="ml-2 rounded-full bg-sage-tint px-2 py-0.5 text-xs font-medium text-sage-deep">
                    This device
                  </span>
                )}
              </p>
              <p className="text-sm text-ink-2">{d.lastActive}</p>
            </div>
            {!d.current && (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setBusyId(d.id);
                  startTransition(async () => {
                    await revokeSessionAction(d.id);
                    toast.success("Signed out that device");
                    router.refresh();
                  });
                }}
              >
                {pending && busyId === d.id ? "Signing out…" : "Sign out"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Button
          variant="destructive"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await revokeOtherSessionsAction();
              toast.success("Signed out of all other devices");
              router.refresh();
            })
          }
        >
          Sign out all other devices
        </Button>
      )}
    </div>
  );
}
