"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatCredits } from "@/lib/format";
import { cn } from "@/lib/cn";
import { loadMoreHistoryAction } from "@/server/actions/wallet";

export type HistoryItem = {
  id: string;
  label: string;
  description: string;
  amount: number;
  tone: "in" | "out" | "held" | "returned" | "neutral";
  balanceAfter: number;
  createdAt: string;
};

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function signed(n: number) {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatCredits(Math.abs(n))}`;
}

export function WalletHistory({
  initial,
  initialCursor,
}: {
  initial: HistoryItem[];
  initialCursor: string | null;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <ul className="divide-y divide-line rounded-card border border-line bg-card">
        {items.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="min-w-0">
              <p className="font-medium">
                {t.label}
                {t.description && t.description !== t.label && (
                  <span className="font-normal text-ink-2"> · {t.description}</span>
                )}
              </p>
              <p className="tabular mt-0.5 text-sm text-ink-2">
                {dateFmt.format(new Date(t.createdAt))}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p
                className={cn(
                  "tabular font-semibold",
                  t.tone === "in" && "text-sage-deep",
                  (t.tone === "held" || t.tone === "returned") && "text-ink-2",
                )}
              >
                {t.tone === "held"
                  ? `${formatCredits(Math.abs(t.amount))} held`
                  : t.tone === "returned"
                    ? `${formatCredits(Math.abs(t.amount))} returned`
                    : signed(t.amount)}
                <span className="sr-only"> credits</span>
              </p>
              <p className="tabular text-xs text-ink-2">Balance {formatCredits(t.balanceAfter)}</p>
            </div>
          </li>
        ))}
      </ul>
      {cursor && (
        <div className="mt-6 flex justify-center">
          <Button
            variant="quiet"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const page = await loadMoreHistoryAction(cursor);
                setItems((prev) => [...prev, ...page.items]);
                setCursor(page.nextCursor);
              })
            }
          >
            {pending ? "Loading…" : "Show earlier activity"}
          </Button>
        </div>
      )}
    </>
  );
}
