"use client";

import { Chip } from "@/components/ui/chip";
import { GENRES_MAX } from "@/lib/validation/profile";
import type { CategoryOption } from "@/server/services/categories";

/** Multi-select genre chips (max GENRES_MAX). Controlled. */
export function GenrePicker({
  categories,
  value,
  onChange,
  labelledBy,
}: {
  categories: CategoryOption[];
  value: string[];
  onChange: (next: string[]) => void;
  labelledBy: string;
}) {
  const full = value.length >= GENRES_MAX;
  return (
    <div>
      <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
        {categories.map((c) => {
          const selected = value.includes(c.id);
          return (
            <Chip
              key={c.id}
              selected={selected}
              disabled={!selected && full}
              onClick={() =>
                onChange(selected ? value.filter((id) => id !== c.id) : [...value, c.id])
              }
              className="disabled:opacity-40"
            >
              {c.name}
            </Chip>
          );
        })}
      </div>
      <p className="mt-3 text-[0.8125rem] text-ink-2" aria-live="polite">
        {value.length === 0
          ? `Pick up to ${GENRES_MAX}.`
          : `${value.length} of ${GENRES_MAX} picked${full ? ". That’s the most you can choose." : "."}`}
      </p>
    </div>
  );
}
