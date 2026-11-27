"use client";

import { useState, useTransition } from "react";
import { CalendarClock, MapPin, Package } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { agreePlanAction, proposePlanAction } from "@/server/actions/messaging";

export type PlanView = {
  method: "MEETUP" | "SHIPPING";
  publicPlace: string | null;
  proposedTime: string | null;
  shippingNote: string | null;
  proposedByMe: boolean;
  proposerName: string;
  agreed: boolean;
};

const when = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function MeetupCard({
  exchangeId,
  plan,
  editable,
  allowsMeetup,
  allowsShipping,
  defaultMethod,
  otherName,
}: {
  exchangeId: string;
  plan: PlanView | null;
  editable: boolean;
  allowsMeetup: boolean;
  allowsShipping: boolean;
  defaultMethod: "MEETUP" | "SHIPPING";
  otherName: string;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <section
      aria-labelledby="plan-title"
      className="rounded-card border border-line bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="plan-title" className="type-h3">
          Handover plan
        </h2>
        {plan && (
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-semibold",
              plan.agreed ? "bg-sage text-white" : "bg-clay-tint text-clay-deep",
            )}
          >
            {plan.agreed ? "Agreed" : "Waiting for agreement"}
          </span>
        )}
      </div>

      {plan ? (
        <div className="mt-4 space-y-2 text-[0.9375rem]">
          {plan.method === "MEETUP" ? (
            <>
              <p className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />{" "}
                {plan.publicPlace}
              </p>
              {plan.proposedTime && (
                <p className="flex items-start gap-2.5">
                  <CalendarClock className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />
                  {when.format(new Date(plan.proposedTime))}
                </p>
              )}
            </>
          ) : (
            <p className="flex items-start gap-2.5 whitespace-pre-line">
              <Package className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />{" "}
              {plan.shippingNote}
            </p>
          )}
          <p className="text-sm text-ink-2">
            Suggested by {plan.proposedByMe ? "you" : plan.proposerName}.
            {!plan.agreed && (plan.proposedByMe ? ` Waiting for ${otherName} to agree.` : "")}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-2">
          Suggest a public place and time, like a café or a metro station, or how you’ll ship it.
        </p>
      )}

      {plan?.method === "SHIPPING" && (
        <Callout className="mt-4">
          Shelfy connects readers. Shipping arrangements and associated costs are agreed directly
          between users.
        </Callout>
      )}

      {editable && (
        <div className="mt-5 flex flex-wrap gap-2">
          {plan && !plan.agreed && !plan.proposedByMe && (
            <Button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await agreePlanAction(exchangeId);
                  if (r.ok) toast.success("Plan agreed. You’re ready to exchange.");
                  else toast.error(r.error.message);
                })
              }
            >
              Agree to this plan
            </Button>
          )}
          <PlanForm
            exchangeId={exchangeId}
            plan={plan}
            allowsMeetup={allowsMeetup}
            allowsShipping={allowsShipping}
            defaultMethod={plan?.method ?? defaultMethod}
            label={plan ? "Suggest a change" : "Suggest a plan"}
            primary={!plan}
          />
        </div>
      )}
    </section>
  );
}

/** India time "YYYY-MM-DDTHH:mm" for a datetime-local input. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16);
}

function PlanForm({
  exchangeId,
  plan,
  allowsMeetup,
  allowsShipping,
  defaultMethod,
  label,
  primary,
}: {
  exchangeId: string;
  plan: PlanView | null;
  allowsMeetup: boolean;
  allowsShipping: boolean;
  defaultMethod: "MEETUP" | "SHIPPING";
  label: string;
  primary: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState(defaultMethod);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={primary ? "primary" : "quiet"}>{label}</Button>
      </DialogTrigger>
      <DialogContent
        variant="sheet"
        title="Plan the handover"
        description="The other reader will be asked to agree."
      >
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            startTransition(async () => {
              const r = await proposePlanAction({ exchangeId, method, ...f });
              if (!r.ok) {
                setErrors(r.error.fieldErrors ?? { form: r.error.message });
                return;
              }
              toast.success("Plan sent.");
              setOpen(false);
            });
          }}
        >
          {allowsMeetup && allowsShipping && (
            <div className="flex gap-2" role="radiogroup" aria-label="Handover method">
              {(["MEETUP", "SHIPPING"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => setMethod(m)}
                  className={cn(
                    "flex-1 rounded-full border px-4 py-2 text-sm font-medium",
                    method === m ? "border-ink bg-ink text-paper" : "border-line bg-card",
                  )}
                >
                  {m === "MEETUP" ? "Meet in person" : "Ship it"}
                </button>
              ))}
            </div>
          )}
          {method === "MEETUP" ? (
            <>
              <Field
                id="publicPlace"
                label="Public place"
                error={errors.publicPlace}
                hint="A café, library, mall or metro station. Never a home address."
              >
                {(a) => (
                  <Input
                    {...a}
                    name="publicPlace"
                    defaultValue={plan?.publicPlace ?? ""}
                    maxLength={200}
                  />
                )}
              </Field>
              <Field
                id="proposedTime"
                label="Day and time"
                optional
                error={errors.proposedTime}
                hint="India time."
              >
                {(a) => (
                  <Input
                    {...a}
                    name="proposedTime"
                    type="datetime-local"
                    defaultValue={toLocalInput(plan?.proposedTime ?? null)}
                  />
                )}
              </Field>
            </>
          ) : (
            <Field
              id="shippingNote"
              label="Shipping plan"
              error={errors.shippingNote}
              hint="Courier or post, when it’ll be sent, and who covers the cost."
            >
              {(a) => (
                <Textarea
                  {...a}
                  name="shippingNote"
                  rows={3}
                  maxLength={500}
                  defaultValue={plan?.shippingNote ?? ""}
                />
              )}
            </Field>
          )}
          {errors.form && <Callout tone="brick">{errors.form}</Callout>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Sending…" : "Send plan"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
