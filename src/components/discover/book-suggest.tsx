"use client";

import { useEffect, useId, useRef, useState } from "react";
import { suggestBooksAction } from "@/server/actions/discovery";
import { cn } from "@/lib/cn";

export type BookSuggestion = { id: string; title: string; author: string; available: number };

/**
 * Text input with book suggestions (ARIA 1.2 combobox). Suggestions load 250 ms after
 * typing stops; stale responses are ignored. Arrow keys move, Enter picks, Escape closes.
 */
export function BookSuggest({
  value,
  onChange,
  onPick,
  onEnter,
  inputClassName,
  ...inputProps
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (s: BookSuggestion) => void;
  /** Enter with no suggestion highlighted. */
  onEnter?: () => void;
  inputClassName?: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const listId = useId();
  const [items, setItems] = useState<BookSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const request = useRef(0);
  const skipNext = useRef(false);

  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    const q = value.trim();
    const id = ++request.current;
    const t = setTimeout(async () => {
      const res = q.length >= 2 ? await suggestBooksAction(q) : [];
      if (id !== request.current) return; // a newer keystroke won
      setItems(res);
      setActive(-1);
      setOpen(res.length > 0);
    }, 250);
    return () => clearTimeout(t);
  }, [value]);

  const pick = (s: BookSuggestion) => {
    skipNext.current = true;
    setOpen(false);
    onPick(s);
  };

  return (
    <div className="relative">
      <input
        {...inputProps}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
          } else if (e.key === "Enter") {
            if (open && active >= 0 && items[active]) {
              e.preventDefault();
              pick(items[active]!);
            } else {
              setOpen(false);
              onEnter?.();
            }
          }
        }}
        className={inputClassName}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggested books"
        hidden={!open}
        className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-card border border-line bg-card py-1 shadow-lift"
      >
        {items.map((s, i) => (
          <li
            key={s.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(s)}
            onMouseEnter={() => setActive(i)}
            className={cn(
              "flex cursor-pointer items-baseline justify-between gap-3 px-4 py-2.5",
              i === active && "bg-paper-2",
            )}
          >
            <span className="min-w-0">
              <span className="block truncate font-serif text-[1.0625rem]">{s.title}</span>
              <span className="block truncate text-sm text-ink-2">{s.author}</span>
            </span>
            <span className="shrink-0 text-xs text-ink-2">
              {s.available ? `${s.available} available` : "Not listed yet"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
