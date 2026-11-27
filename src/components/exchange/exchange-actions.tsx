"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import {
  cancelExchangeAction,
  disputeExchangeAction,
  exchangeAction,
} from "@/server/actions/exchanges";
import type { ExchangeEvent } from "@/server/domain/exchange-machine";

const DONE: Record<string, string> = {
  accept: "Accepted. Time to plan the handover.",
  decline: "Declined.",
  withdraw: "Request withdrawn.",
  confirm: "Handover confirmed.",
};

export function ExchangeActions({
  id,
  actions,
  type,
  role,
  otherName,
}: {
  id: string;
  actions: ExchangeEvent[];
  type: "CREDIT" | "DIRECT";
  role: "initiator" | "counterparty" | "system" | "admin";
  otherName: string;
}) {
  const [pending, startTransition] = useTransition();
  const run = (action: "accept" | "decline" | "withdraw" | "confirm") =>
    startTransition(async () => {
      const r = await exchangeAction(id, action);
      if (r.ok) toast.success(DONE[action]);
      else toast.error(r.error.message);
    });
  const has = (a: ExchangeEvent) => actions.includes(a);
  if (!actions.length) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {has("accept") && (
        <Button size="lg" disabled={pending} onClick={() => run("accept")}>
          {type === "CREDIT" ? "Accept request" : "Accept swap"}
        </Button>
      )}
      {has("confirm") && (
        <ConfirmDialog
          disabled={pending}
          onConfirm={() => run("confirm")}
          body={
            role === "initiator" && type === "CREDIT"
              ? `Only confirm once you have the book. When you both confirm, your held credits go to ${otherName}.`
              : `Only confirm once the book has changed hands.${type === "CREDIT" ? ` When you both confirm, the credits come to you.` : ""}`
          }
        />
      )}
      {has("decline") && (
        <Button size="lg" variant="ghost" disabled={pending} onClick={() => run("decline")}>
          Decline
        </Button>
      )}
      {has("withdraw") && (
        <Button size="lg" variant="ghost" disabled={pending} onClick={() => run("withdraw")}>
          Withdraw request
        </Button>
      )}
      {has("cancel") && (
        <ReasonDialog
          trigger="Cancel exchange"
          title="Cancel this exchange?"
          description={`Tell ${otherName} why. The book goes back on the shelf${type === "CREDIT" ? " and held credits are returned" : ""}.`}
          label="Reason"
          submit="Cancel exchange"
          onSubmit={(reason) => cancelExchangeAction({ exchangeId: id, reason })}
          done="Exchange cancelled."
        />
      )}
      {has("dispute") && (
        <ReasonDialog
          trigger="Report a problem"
          title="Report a problem"
          description="The exchange is paused and Shelfy’s team reviews it. Credits and books stay where they are until then."
          label="What happened?"
          submit="Send for review"
          onSubmit={(reason) => disputeExchangeAction({ exchangeId: id, reason })}
          done="Sent for review."
          max={1000}
        />
      )}
    </div>
  );
}

function ConfirmDialog({
  body,
  onConfirm,
  disabled,
}: {
  body: string;
  onConfirm: () => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" disabled={disabled}>
          Confirm handover
        </Button>
      </DialogTrigger>
      <DialogContent title="Confirm the handover?" description={body}>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost">Not yet</Button>
          </DialogClose>
          <Button
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            Yes, it’s done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({
  trigger,
  title,
  description,
  label,
  submit,
  onSubmit,
  done,
  max = 500,
}: {
  trigger: string;
  title: string;
  description: string;
  label: string;
  submit: string;
  onSubmit: (reason: string) => Promise<{
    ok: boolean;
    error?: { message: string; fieldErrors?: Partial<Record<string, string>> };
  }>;
  done: string;
  max?: number;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" variant={trigger.startsWith("Report") ? "ghost" : "destructive"}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent variant="sheet" title={title} description={description}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const r = await onSubmit(reason);
              if (!r.ok)
                return setError(r.error?.fieldErrors?.reason ?? r.error?.message ?? "Try again.");
              toast.success(done);
              setOpen(false);
            });
          }}
        >
          <Field id="reason" label={label} error={error ?? undefined}>
            {(a) => (
              <Textarea
                {...a}
                rows={4}
                maxLength={max}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          {error && !error.includes("Tell us") && <Callout tone="brick">{error}</Callout>}
          <Button type="submit" variant="destructive" className="w-full" disabled={pending}>
            {pending ? "Sending…" : submit}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
