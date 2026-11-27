"use client";

import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { REASON_LABELS, REPORT_REASONS } from "@/lib/validation/trust";
import { reportAction } from "@/server/actions/trust";

type ReportType = keyof typeof REPORT_REASONS;
const NOUN: Record<ReportType, string> = {
  LISTING: "listing",
  USER: "reader",
  MESSAGE: "message",
  REVIEW: "review",
};

export function ReportButton({
  type,
  targetId,
  className,
  compact,
}: {
  type: ReportType;
  targetId: string;
  className?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [details, setDetails] = useState("");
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
        {compact ? (
          <button
            type="button"
            className={cn(
              "text-[0.6875rem] text-ink-2 underline-offset-2 hover:underline",
              className,
            )}
          >
            Report
          </button>
        ) : (
          <Button variant="ghost" size="sm" className={className}>
            <Flag /> Report {NOUN[type]}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        variant="sheet"
        title={`Report this ${NOUN[type]}`}
        description="Reports are private. Shelfy’s team reviews every one."
      >
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              const r = await reportAction({ type, targetId, reason, details });
              if (!r.ok)
                return setError(
                  r.error.fieldErrors?.details ?? r.error.fieldErrors?.reason ?? r.error.message,
                );
              toast.success("Thanks. Our team will take a look.");
              setOpen(false);
              setReason("");
              setDetails("");
            });
          }}
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium">What’s wrong?</legend>
            <div className="space-y-2">
              {REPORT_REASONS[type].map((r) => (
                <label
                  key={r}
                  className="flex cursor-pointer items-center gap-3 rounded-card border border-line bg-card px-3 py-2.5 has-[:checked]:border-ink"
                >
                  <input
                    type="radio"
                    name="reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-ink"
                    required
                  />
                  {REASON_LABELS[r]}
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="report-details" label="Details" optional={reason !== "OTHER"}>
            {(a) => (
              <Textarea
                {...a}
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            )}
          </Field>
          {error && (
            <Callout tone="brick" role="alert">
              {error}
            </Callout>
          )}
          <Button type="submit" className="w-full" disabled={pending || !reason}>
            {pending ? "Sending…" : "Send report"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
