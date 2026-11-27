"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { CONDITIONS } from "@/lib/conditions";
import { cn } from "@/lib/cn";
import {
  DISTANCE_OPTIONS_KM,
  LISTED_WITHIN_DAYS,
  toQueryString,
  type SearchFilters,
  type SearchSort,
} from "@/lib/validation/search";
import { fieldBase } from "@/components/ui/input";
import { BookSuggest } from "./book-suggest";

type Option = { id: string; slug?: string; name: string };

const SORT_LABELS: Record<SearchSort, string> = {
  relevance: "Best match",
  recent: "Recently listed",
  credits_asc: "Lowest credits",
  credits_desc: "Highest credits",
  nearest: "Nearest first",
};

const href = (f: SearchFilters) => `/discover${toQueryString(f)}` as Route;

export function DiscoverControls({
  filters,
  categories,
  cities,
  hasOrigin,
}: {
  filters: SearchFilters;
  categories: Option[];
  cities: Option[];
  /** Distance filters and "nearest" need the viewer's neighbourhood or a chosen city. */
  hasOrigin: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState(filters.q ?? "");
  const [, startTransition] = useTransition();
  const typed = useRef(false);

  // Debounced live search: update the URL 400 ms after typing stops.
  useEffect(() => {
    if (!typed.current) return;
    const t = setTimeout(() => {
      startTransition(() =>
        router.replace(href({ ...filters, q: q.trim() || undefined }), { scroll: false }),
      );
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const go = (next: SearchFilters) =>
    startTransition(() => router.push(href(next), { scroll: false }));
  const activeCategory = filters.category?.length === 1 ? filters.category[0] : null;
  const filterCount = [
    filters.condition?.length,
    filters.min != null || filters.max != null,
    filters.city,
    filters.distance,
    filters.method,
    filters.within,
    (filters.category?.length ?? 0) > 1,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go({ ...filters, q: q.trim() || undefined });
        }}
        className="flex gap-2"
      >
        <label htmlFor="discover-q" className="sr-only">
          Search by title, author or category
        </label>
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 z-10 size-4.5 -translate-y-1/2 text-ink-2"
          />
          <BookSuggest
            id="discover-q"
            name="q"
            type="search"
            enterKeyHint="search"
            placeholder="Title, author or category"
            value={q}
            onChange={(v) => {
              typed.current = true;
              setQ(v);
            }}
            onPick={(s) => {
              typed.current = false;
              setQ(s.title);
              go({ ...filters, q: s.title });
            }}
            inputClassName={cn(fieldBase, "h-13 rounded-full pr-4 pl-11 text-base")}
          />
        </div>
        <FiltersSheet
          filters={{ ...filters, q: q.trim() || undefined }}
          cities={cities}
          categories={categories}
          hasOrigin={hasOrigin}
          count={filterCount}
          onApply={go}
        />
      </form>

      <nav aria-label="Categories" className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          <li>
            <Chip asLink selected={!filters.category?.length}>
              <Link href={href({ ...filters, category: undefined })} scroll={false}>
                All
              </Link>
            </Chip>
          </li>
          {categories.map((c) => (
            <li key={c.id}>
              <Chip asLink selected={activeCategory === c.slug}>
                <Link
                  href={href({
                    ...filters,
                    category: activeCategory === c.slug ? undefined : [c.slug!],
                  })}
                  scroll={false}
                >
                  {c.name}
                </Link>
              </Chip>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function FiltersSheet({
  filters,
  categories,
  cities,
  hasOrigin,
  count,
  onApply,
}: {
  filters: SearchFilters;
  categories: Option[];
  cities: Option[];
  hasOrigin: boolean;
  count: number;
  onApply: (f: SearchFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SearchFilters>(filters);
  const set = <K extends keyof SearchFilters>(k: K, v: SearchFilters[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));
  const toggle = (k: "condition" | "category", v: string) =>
    setDraft((d) => {
      const cur = (d[k] as string[] | undefined) ?? [];
      const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      return { ...d, [k]: next.length ? next : undefined } as SearchFilters;
    });
  const canMeasure = hasOrigin || Boolean(draft.city);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setDraft(filters);
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="quiet" className="h-13 shrink-0 px-4.5">
          <SlidersHorizontal />
          <span className="max-sm:sr-only">Filters</span>
          {count > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-ink text-[0.6875rem] text-paper">
              {count}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent variant="sheet" title="Filter and sort" className="md:max-w-xl">
        <div className="space-y-7">
          <Field id="sort" label="Sort by">
            {(a) => (
              <Select
                {...a}
                value={draft.sort ?? (draft.q ? "relevance" : "recent")}
                onChange={(e) => set("sort", e.target.value as SearchSort)}
              >
                {(Object.keys(SORT_LABELS) as SearchSort[])
                  .filter((s) => (s !== "relevance" || draft.q) && (s !== "nearest" || canMeasure))
                  .map((s) => (
                    <option key={s} value={s}>
                      {SORT_LABELS[s]}
                    </option>
                  ))}
              </Select>
            )}
          </Field>

          <Group label="Category">
            {categories.map((c) => (
              <Chip
                key={c.id}
                selected={draft.category?.includes(c.slug!) ?? false}
                onClick={() => toggle("category", c.slug!)}
              >
                {c.name}
              </Chip>
            ))}
          </Group>

          <Group label="Condition">
            {CONDITIONS.map((c) => (
              <Chip
                key={c.value}
                selected={draft.condition?.includes(c.value) ?? false}
                onClick={() => toggle("condition", c.value)}
              >
                {c.label}
              </Chip>
            ))}
          </Group>

          <fieldset>
            <legend className="mb-3 text-sm font-medium">Credits</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field id="min" label="From">
                {(a) => (
                  <Input
                    {...a}
                    inputMode="numeric"
                    placeholder="Any"
                    value={draft.min ?? ""}
                    onChange={(e) =>
                      set(
                        "min",
                        e.target.value ? Number(e.target.value.replace(/\D/g, "")) : undefined,
                      )
                    }
                  />
                )}
              </Field>
              <Field id="max" label="To">
                {(a) => (
                  <Input
                    {...a}
                    inputMode="numeric"
                    placeholder="Any"
                    value={draft.max ?? ""}
                    onChange={(e) =>
                      set(
                        "max",
                        e.target.value ? Number(e.target.value.replace(/\D/g, "")) : undefined,
                      )
                    }
                  />
                )}
              </Field>
            </div>
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="city" label="City">
              {(a) => (
                <Select
                  {...a}
                  value={draft.city ?? ""}
                  onChange={(e) => set("city", e.target.value || undefined)}
                >
                  <option value="">Anywhere</option>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              id="distance"
              label="Distance"
              hint={
                canMeasure ? undefined : "Choose a city, or add your neighbourhood in Settings."
              }
            >
              {(a) => (
                <Select
                  {...a}
                  disabled={!canMeasure}
                  value={draft.distance ?? ""}
                  onChange={(e) =>
                    set("distance", e.target.value ? Number(e.target.value) : undefined)
                  }
                >
                  <option value="">Any distance</option>
                  {DISTANCE_OPTIONS_KM.map((d) => (
                    <option key={d} value={d}>
                      Within {d} km
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <Group label="Exchange type">
            {(["meetup", "shipping"] as const).map((m) => (
              <Chip
                key={m}
                selected={draft.method === m}
                onClick={() => set("method", draft.method === m ? undefined : m)}
              >
                {m === "meetup" ? "Meet in person" : "Can ship"}
              </Chip>
            ))}
          </Group>

          <Group label="Listed">
            {LISTED_WITHIN_DAYS.map((d) => (
              <Chip
                key={d}
                selected={draft.within === d}
                onClick={() => set("within", draft.within === d ? undefined : d)}
              >
                {d === 1 ? "Today" : `Last ${d} days`}
              </Chip>
            ))}
          </Group>
        </div>

        <div className="sticky -bottom-6 -mx-6 mt-8 flex gap-3 border-t border-line bg-card px-6 pt-4 pb-1">
          <Button type="button" variant="ghost" onClick={() => setDraft({ q: filters.q })}>
            <X /> Clear
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={() => {
              setOpen(false);
              onApply(draft);
            }}
          >
            Show books
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
