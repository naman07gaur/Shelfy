"use client";

import { useState, useTransition } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { saveReviewAction } from "@/server/actions/trust";

const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function ReviewForm({
  exchangeId,
  otherName,
  existing,
}: {
  exchangeId: string;
  otherName: string;
  existing: { rating: number; body: string } | null;
}) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-4 rounded-card border border-line bg-card p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await saveReviewAction(
            { exchangeId, rating, body },
            existing ? "update" : "create",
          );
          if (!r.ok) return setError(r.error.fieldErrors?.rating ?? r.error.message);
          setError(null);
          toast.success(
            existing
              ? "Review updated"
              : `Thanks! Your review helps others swap with ${otherName}.`,
          );
        });
      }}
    >
      <h2 className="type-h3">
        {existing ? "Your review" : `How was swapping with ${otherName}?`}
      </h2>
      <fieldset>
        <legend className="sr-only">Rating</legend>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sage"
            >
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                className="sr-only"
              />
              <span className="sr-only">
                {n} {n === 1 ? "star" : "stars"}
              </span>
              <Star
                aria-hidden
                className={cn("size-8", n <= rating ? "fill-ochre text-ochre" : "text-line-strong")}
                strokeWidth={1.5}
              />
            </label>
          ))}
          <span className="ml-2 text-sm text-ink-2" aria-live="polite">
            {WORDS[rating]}
          </span>
        </div>
      </fieldset>
      <Field
        id="review-body"
        label="A few words"
        optional
        hint="Was the book as described? Was the handover easy?"
      >
        {(a) => (
          <Textarea
            {...a}
            rows={3}
            maxLength={1000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        )}
      </Field>
      {error && (
        <Callout tone="brick" role="alert">
          {error}
        </Callout>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || rating === 0}>
          {pending ? "Saving…" : existing ? "Update review" : "Post review"}
        </Button>
        <span className="text-xs text-ink-2">You can edit it for 48 hours.</span>
      </div>
    </form>
  );
}
