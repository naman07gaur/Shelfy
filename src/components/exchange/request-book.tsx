"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { formatCredits } from "@/lib/format";
import { cn } from "@/lib/cn";
import { requestBookAction } from "@/server/actions/exchanges";

type Method = "MEETUP" | "SHIPPING";

export function RequestBook({
  listingId,
  title,
  creditValue,
  available,
  allowsMeetup,
  allowsShipping,
}: {
  listingId: string;
  title: string;
  creditValue: number;
  available: number;
  allowsMeetup: boolean;
  allowsShipping: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>(allowsMeetup ? "MEETUP" : "SHIPPING");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const short = creditValue - available;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg">Request this book</Button>
      </DialogTrigger>
      <DialogContent
        variant="sheet"
        title={`Request ${title}`}
        description="The owner has 7 days to accept or decline."
      >
        {short > 0 ? (
          <div className="space-y-4">
            <Callout tone="clay">
              This book is {formatCredits(creditValue)} credits and you have{" "}
              {formatCredits(available)}. You need {formatCredits(short)} more.
            </Callout>
            <p className="text-sm text-ink-2">
              List a book you’ve finished. When someone takes it, you earn credits.
            </p>
            <Button asChild className="w-full">
              <Link href="/books/new">List a book</Link>
            </Button>
          </div>
        ) : (
          <form
            className="space-y-6"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              startTransition(async () => {
                const r = await requestBookAction({ listingId, method, note });
                if (!r.ok)
                  return setError(
                    r.error.fieldErrors?.note ?? r.error.fieldErrors?.method ?? r.error.message,
                  );
                toast.success(
                  `${formatCredits(creditValue)} credits held. We’ve let the owner know.`,
                );
                setOpen(false);
                router.push(`/exchanges/${r.data.id}` as Route);
              });
            }}
          >
            {allowsMeetup && allowsShipping && (
              <fieldset>
                <legend className="mb-3 text-sm font-medium">How would you like to get it?</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["MEETUP", "SHIPPING"] as const).map((m) => (
                    <label
                      key={m}
                      className={cn(
                        "flex cursor-pointer gap-3 rounded-card border bg-card p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sage",
                        method === m ? "border-ink" : "border-line",
                      )}
                    >
                      <input
                        type="radio"
                        name="method"
                        value={m}
                        checked={method === m}
                        onChange={() => setMethod(m)}
                        className="mt-1 accent-ink"
                      />
                      <span>
                        <span className="block font-medium">
                          {m === "MEETUP" ? "Meet in person" : "Shipping"}
                        </span>
                        <span className="mt-1 block text-sm text-ink-2">
                          {m === "MEETUP"
                            ? "At a public place you both agree on."
                            : "Shipping and its cost are agreed between you."}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Field
              id="note"
              label="A note to the owner"
              optional
              hint="Say hello, or when you could meet."
            >
              {(a) => (
                <Textarea
                  {...a}
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              )}
            </Field>
            <div className="rounded-card bg-clay-tint/60 p-4 text-sm leading-relaxed">
              <strong className="font-medium">
                {formatCredits(creditValue)} credits will be held
              </strong>
              , not spent. They move to the owner only after you both confirm the handover, and come
              back if it doesn’t go ahead. You’ll have {formatCredits(available - creditValue)} left
              to spend.
            </div>
            {error && (
              <Callout tone="brick" role="alert">
                {error}
              </Callout>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending ? "Sending…" : `Hold ${formatCredits(creditValue)} credits and request`}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
