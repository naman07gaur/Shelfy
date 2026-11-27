"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import type { ActionResult } from "@/server/services/errors";

/**
 * Admin button → dialog with a required reason (kept in the audit log).
 * `hidden` become hidden inputs; `children` can add extra fields.
 */
export function AdminAction({
  label,
  title,
  description,
  action,
  hidden,
  children,
  variant = "quiet",
  submitLabel,
  done,
}: {
  label: string;
  title: string;
  description?: string;
  action: (f: FormData) => Promise<ActionResult>;
  hidden: Record<string, string>;
  children?: React.ReactNode;
  variant?: "quiet" | "destructive" | "primary" | "ghost";
  submitLabel?: string;
  done: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={variant}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} description={description}>
        <form
          className="space-y-4"
          action={(f) =>
            startTransition(async () => {
              const r = await action(f);
              if (!r.ok) return setError(r.error.message);
              toast.success(done);
              setOpen(false);
            })
          }
        >
          {Object.entries(hidden).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          {children}
          <Field id="reason" label="Reason" hint="Required. Kept in the audit log.">
            {(a) => (
              <Textarea {...a} name="reason" rows={3} required minLength={3} maxLength={1000} />
            )}
          </Field>
          {error && (
            <Callout tone="brick" role="alert">
              {error}
            </Callout>
          )}
          <Button
            type="submit"
            variant={variant === "destructive" ? "destructive" : "primary"}
            className="w-full"
            disabled={pending}
          >
            {pending ? "Saving…" : (submitLabel ?? label)}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
