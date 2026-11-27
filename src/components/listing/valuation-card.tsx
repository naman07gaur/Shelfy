"use client";

import { BookmarkGlyph } from "@/components/brand/bookmark-glyph";
import { Button } from "@/components/ui/button";
import { getCondition, type BookCondition } from "@/lib/conditions";
import { formatCredits, formatRupees } from "@/lib/format";
import type { Valuation } from "@/server/domain/valuation";

/** The suggested value, and a slider that can only move within the allowed band. */
export function ValuationCard({
  valuation,
  value,
  onChange,
  step,
  mrpPaise,
  condition,
  conditionPct,
  categoryPct,
  error,
}: {
  valuation: Valuation;
  value: number;
  onChange: (v: number) => void;
  step: number;
  mrpPaise: number;
  condition: BookCondition;
  conditionPct: number;
  categoryPct: number;
  error?: string;
}) {
  const { min, max, suggested } = valuation;
  const span = Math.max(1, max - min);
  const pct = (n: number) => `${((n - min) / span) * 100}%`;

  return (
    <div className="rounded-card border border-line bg-card p-5 sm:p-7">
      <p className="type-kicker">Credit value</p>
      <p
        className="mt-3 flex items-center gap-3 font-serif text-6xl leading-none"
        aria-live="polite"
      >
        <BookmarkGlyph className="size-8" />
        <span className="tabular">{formatCredits(value)}</span>
        <span className="font-sans text-base text-ink-2">credits</span>
      </p>

      <div className="mt-8">
        <label htmlFor="creditValue" className="sr-only">
          Credit value
        </label>
        <div className="relative">
          <input
            id="creditValue"
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-valuetext={`${value} credits`}
            aria-describedby="value-range"
            onChange={(e) => onChange(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-sage"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-3 h-2 w-px -translate-x-1/2 bg-ink-2"
            style={{ left: pct(suggested) }}
          />
        </div>
        <div id="value-range" className="mt-4 flex justify-between text-sm text-ink-2">
          <span>{formatCredits(min)}</span>
          <span>Suggested {formatCredits(suggested)}</span>
          <span>{formatCredits(max)}</span>
        </div>
      </div>

      {value !== suggested && (
        <Button variant="link" size="sm" className="mt-3" onClick={() => onChange(suggested)}>
          Use the suggested value
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[0.8125rem] text-brick">
          {error}
        </p>
      )}

      <div className="mt-6 border-t border-line pt-5 text-sm leading-relaxed text-ink-2">
        <p>Suggested value based on the book’s original price and condition.</p>
        <p className="tabular mt-2">
          {formatRupees(mrpPaise)} × {getCondition(condition).label} ({conditionPct}%)
          {categoryPct !== 100 && ` × category (${categoryPct}%)`} ≈ {formatCredits(suggested)}{" "}
          credits. You can adjust it by up to the range shown.
        </p>
      </div>
    </div>
  );
}
