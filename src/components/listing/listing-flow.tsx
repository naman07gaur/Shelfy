"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Kicker } from "@/components/layout/section-heading";
import { ConditionScale } from "@/components/book/condition-scale";
import { LocationFields } from "@/components/profile/location-fields";
import { CONDITIONS, type BookCondition } from "@/lib/conditions";
import { formatCredits, formatRupees } from "@/lib/format";
import { cn } from "@/lib/cn";
import { toFieldErrors, type FieldErrors } from "@/lib/validation/auth";
import {
  DESCRIPTION_MAX,
  conditionSchema,
  listingBookSchema,
  listingInputSchema,
  mrpRupeesSchema,
} from "@/lib/validation/listing";
import {
  isWithinBand,
  valuate,
  type Valuation,
  type ValuationRuleData,
} from "@/server/domain/valuation";
import {
  checkDraftImagesAction,
  createListingAction,
  updateListingAction,
} from "@/server/actions/listings";
import type { CategoryOption } from "@/server/services/categories";
import type { CityWithAreas } from "@/server/services/locations";
import { PhotoManager, type DraftPhoto } from "./photo-manager";
import { ValuationCard } from "./valuation-card";

export type ListingDraft = {
  images: DraftPhoto[];
  title: string;
  author: string;
  categoryId: string;
  edition: string;
  publicationYear: string;
  condition: BookCondition | "";
  mrpRupees: string;
  creditValue: number | null;
  description: string;
  cityId: string | null;
  areaId: string | null;
  allowsMeetup: boolean;
  allowsShipping: boolean;
};

type Props = {
  mode: "create" | "edit";
  listingId?: string;
  /** Scopes the browser draft to this account. */
  userId: string;
  initial: ListingDraft;
  /** Edit mode: band the listing was valued under, kept while price inputs are unchanged. */
  lockedValuation?: Valuation & { mrpPaise: number; condition: string; categoryFactorPct: number };
  rule: ValuationRuleData;
  categoryFactors: Record<string, number>;
  categories: CategoryOption[];
  cities: CityWithAreas[];
  maxPhotos: number;
  maxPhotoBytes: number;
};

const STEPS = [
  "Photos",
  "The book",
  "Condition",
  "Original price",
  "Credit value",
  "Handover",
] as const;

/** Which step owns each field, so server errors can send the reader back to the right place. */
const FIELD_STEP: Record<string, number> = {
  imageIds: 0,
  title: 1,
  author: 1,
  categoryId: 1,
  edition: 1,
  publicationYear: 1,
  condition: 2,
  mrpRupees: 3,
  creditValue: 4,
  description: 5,
  areaId: 5,
  allowsMeetup: 5,
};

const draftKey = (userId: string) => `shelfy:listing-draft:v1:${userId}`;

export function ListingFlow(props: Props) {
  const { mode, rule, categoryFactors, categories, cities } = props;
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<ListingDraft>(props.initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [pending, startTransition] = useTransition();
  const hydrated = useRef(false);

  const set = <K extends keyof ListingDraft>(k: K, v: ListingDraft[K]) =>
    setD((prev) => ({ ...prev, [k]: v }));

  // ── Draft persistence (create mode only; browser-local, per account) ──
  useEffect(() => {
    if (mode !== "create") return;
    let saved: ListingDraft | null = null;
    try {
      const raw = localStorage.getItem(draftKey(props.userId));
      saved = raw ? (JSON.parse(raw) as ListingDraft) : null;
    } catch {
      saved = null;
    }
    hydrated.current = true;
    if (!saved) return;
    const draft = saved;
    void checkDraftImagesAction(draft.images.map((i) => i.id)).then((live) => {
      setD({ ...props.initial, ...draft, images: live });
      setRestored(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode !== "create" || !hydrated.current) return;
    try {
      localStorage.setItem(draftKey(props.userId), JSON.stringify(d));
    } catch {
      // Private mode or full storage: the flow still works, just without a saved draft.
    }
  }, [d, mode, props.userId]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey(props.userId));
    } catch {}
  };

  // ── Valuation (same pure function the server uses) ──
  const categoryPct = categoryFactors[d.categoryId] ?? 100;
  const mrpParsed = mrpRupeesSchema.safeParse(d.mrpRupees);
  const mrpPaise = mrpParsed.success ? mrpParsed.data * 100 : null;
  const valuation = useMemo<
    { ok: true; value: Valuation } | { ok: false; message: string } | null
  >(() => {
    if (mrpPaise == null || !d.condition) return null;
    const locked = props.lockedValuation;
    if (
      locked &&
      locked.mrpPaise === mrpPaise &&
      locked.condition === d.condition &&
      locked.categoryFactorPct === categoryPct
    ) {
      return { ok: true, value: locked };
    }
    const r = valuate(rule, { mrpPaise, condition: d.condition, categoryFactorPct: categoryPct });
    if (r.ok) return r;
    const message =
      r.error === "MRP_TOO_LOW"
        ? `The printed price must be at least ${formatRupees(rule.mrpMinPaise)}.`
        : r.error === "MRP_TOO_HIGH"
          ? `For prices above ${formatRupees(rule.mrpMaxPaise)}, contact us before listing.`
          : "Use whole rupees, like 599.";
    return { ok: false, message };
  }, [mrpPaise, d.condition, categoryPct, rule, props.lockedValuation]);

  // The chosen value always sits inside the current band: if price inputs move the band,
  // it falls back to the new suggestion.
  const band = valuation?.ok ? valuation.value : null;
  const creditValue =
    band && d.creditValue != null && isWithinBand(band, d.creditValue)
      ? d.creditValue
      : (band?.suggested ?? null);

  // ── Navigation ──
  function go(n: number) {
    setErrors({});
    setFormError(null);
    setStep(n);
    requestAnimationFrame(() => {
      document.getElementById("listing-step-title")?.focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  function validateStep(s: number): FieldErrors {
    switch (s) {
      case 0:
        return d.images.length ? {} : { imageIds: "Add at least one photo of the book." };
      case 1: {
        const r = listingBookSchema.safeParse(d);
        return r.success ? {} : toFieldErrors(r.error);
      }
      case 2:
        return conditionSchema.safeParse(d.condition).success
          ? {}
          : { condition: "Choose the book’s condition." };
      case 3: {
        if (!mrpParsed.success) return toFieldErrors(mrpParsed.error, "mrpRupees");
        if (valuation && !valuation.ok) return { mrpRupees: valuation.message };
        return {};
      }
      case 4:
        return band && creditValue != null && isWithinBand(band, creditValue)
          ? {}
          : { creditValue: "Pick a value from the slider." };
      default:
        return {};
    }
  }

  function next() {
    const e = validateStep(step);
    if (Object.keys(e).length) {
      setErrors(e);
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(),
      );
      return;
    }
    go(step + 1);
  }

  function publish() {
    const payload = {
      ...d,
      imageIds: d.images.map((i) => i.id),
      areaId: d.areaId ?? "",
      creditValue: creditValue ?? 0,
    };
    const parsed = listingInputSchema.safeParse(payload);
    if (!parsed.success) {
      const fe = toFieldErrors(parsed.error);
      const first = Math.min(...Object.keys(fe).map((k) => FIELD_STEP[k] ?? 5));
      setErrors(fe);
      if (first !== step) setStep(first);
      return;
    }
    setFormError(null);
    startTransition(async () => {
      const r =
        mode === "create"
          ? await createListingAction(payload)
          : await updateListingAction(props.listingId!, payload);
      if (r.ok) {
        clearDraft();
        toast.success(mode === "create" ? "Your book is on the shelf" : "Listing updated");
        router.push(`/books/${r.data.id}` as Route);
        return;
      }
      const fe = r.error.fieldErrors ?? {};
      setErrors(fe);
      const steps = Object.keys(fe).map((k) => FIELD_STEP[k] ?? 5);
      if (steps.length) setStep(Math.min(...steps));
      else setFormError(r.error.message);
    });
  }

  const conditionPct = d.condition ? rule.conditionFactorsPct[d.condition] : 0;
  const isLast = step === STEPS.length - 1;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="mb-8">
        <Kicker>
          {String(step + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")} ·{" "}
          {STEPS[step]}
        </Kicker>
        <ol className="mt-4 grid grid-cols-6 gap-1.5" aria-label="Progress">
          {STEPS.map((label, i) => (
            <li key={label} className={cn("h-1 rounded-full", i <= step ? "bg-sage" : "bg-line")}>
              <span className="sr-only">
                {label}
                {i < step ? ", done" : i === step ? ", current" : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {restored && mode === "create" && (
        <Callout tone="sage" className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <span>We restored the listing you started earlier.</span>
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              clearDraft();
              setD(props.initial);
              setRestored(false);
              go(0);
            }}
          >
            Start over
          </Button>
        </Callout>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={step}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }}
          aria-labelledby="listing-step-title"
        >
          {step === 0 && (
            <StepIntro
              title="Show us the book."
              lede="Real photos help readers trust what they’re getting. The first one becomes the cover."
            />
          )}
          {step === 1 && (
            <StepIntro title="Which book is it?" lede="As it’s printed on the cover." />
          )}
          {step === 2 && (
            <StepIntro
              title="How has it been loved?"
              lede="Be honest. It sets the value and the other reader’s expectations."
            />
          )}
          {step === 3 && (
            <StepIntro
              title="What’s the printed price?"
              lede="The MRP on the back cover or inside flap, in rupees."
            />
          )}
          {step === 4 && (
            <StepIntro
              title="Set its value."
              lede="Credits are Shelfy’s only currency. You can move the suggestion a little either way."
            />
          )}
          {step === 5 && (
            <StepIntro
              title="Where can it change hands?"
              lede="Only your neighbourhood is shown, never your address."
            />
          )}

          <div className="mt-8">
            {step === 0 && (
              <PhotoManager
                photos={d.images}
                onChange={(v) =>
                  setD((prev) => ({
                    ...prev,
                    images: typeof v === "function" ? v(prev.images) : v,
                  }))
                }
                maxPhotos={props.maxPhotos}
                maxBytes={props.maxPhotoBytes}
                error={errors.imageIds}
              />
            )}

            {step === 1 && (
              <div className="space-y-5">
                <Field id="title" label="Title" error={errors.title}>
                  {(a) => (
                    <Input
                      {...a}
                      value={d.title}
                      onChange={(e) => set("title", e.target.value)}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <Field id="author" label="Author" error={errors.author}>
                  {(a) => (
                    <Input
                      {...a}
                      value={d.author}
                      onChange={(e) => set("author", e.target.value)}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <Field id="categoryId" label="Category" error={errors.categoryId}>
                  {(a) => (
                    <Select
                      {...a}
                      value={d.categoryId}
                      onChange={(e) => set("categoryId", e.target.value)}
                    >
                      <option value="" disabled>
                        Choose a category
                      </option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    id="edition"
                    label="Edition"
                    optional
                    error={errors.edition}
                    hint="e.g. 2nd edition, Penguin Classics"
                  >
                    {(a) => (
                      <Input
                        {...a}
                        value={d.edition}
                        onChange={(e) => set("edition", e.target.value)}
                      />
                    )}
                  </Field>
                  <Field
                    id="publicationYear"
                    label="Year published"
                    optional
                    error={errors.publicationYear}
                  >
                    {(a) => (
                      <Input
                        {...a}
                        inputMode="numeric"
                        value={d.publicationYear}
                        onChange={(e) =>
                          set("publicationYear", e.target.value.replace(/\D/g, "").slice(0, 4))
                        }
                      />
                    )}
                  </Field>
                </div>
              </div>
            )}

            {step === 2 && (
              <fieldset aria-describedby={errors.condition ? "condition-error" : undefined}>
                <legend className="sr-only">Condition</legend>
                <div className="space-y-3">
                  {CONDITIONS.map((c) => (
                    <label
                      key={c.value}
                      className={cn(
                        "flex cursor-pointer gap-4 rounded-card border bg-card p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sage",
                        d.condition === c.value
                          ? "border-ink"
                          : "border-line hover:border-line-strong",
                      )}
                    >
                      <input
                        type="radio"
                        name="condition"
                        value={c.value}
                        checked={d.condition === c.value}
                        onChange={() => set("condition", c.value)}
                        className="mt-1 size-4 accent-ink"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{c.label}</span>
                          <ConditionScale condition={c.value} showLabel={false} />
                        </span>
                        <span className="mt-1 block text-sm text-ink-2">{c.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {errors.condition && (
                  <p id="condition-error" role="alert" className="mt-3 text-[0.8125rem] text-brick">
                    {errors.condition}
                  </p>
                )}
              </fieldset>
            )}

            {step === 3 && (
              <div className="max-w-xs">
                <Field
                  id="mrpRupees"
                  label="Printed price (MRP)"
                  error={errors.mrpRupees}
                  hint={`Between ${formatRupees(rule.mrpMinPaise)} and ${formatRupees(rule.mrpMaxPaise)}.`}
                >
                  {(a) => (
                    <div className="relative">
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-2"
                      >
                        ₹
                      </span>
                      <Input
                        {...a}
                        inputMode="numeric"
                        className="tabular pl-8"
                        value={d.mrpRupees}
                        onChange={(e) =>
                          set("mrpRupees", e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                      />
                    </div>
                  )}
                </Field>
              </div>
            )}

            {step === 4 && band && mrpPaise != null && d.condition && creditValue != null && (
              <ValuationCard
                valuation={band}
                value={creditValue}
                onChange={(v) => set("creditValue", v)}
                step={rule.roundTo}
                mrpPaise={mrpPaise}
                condition={d.condition}
                conditionPct={conditionPct}
                categoryPct={categoryPct}
                error={errors.creditValue}
              />
            )}

            {step === 5 && (
              <div className="space-y-8">
                <LocationFields
                  cities={cities}
                  defaultCityId={d.cityId}
                  defaultAreaId={d.areaId}
                  errors={{ cityId: errors.cityId, areaId: errors.areaId }}
                  areaRequired
                  onChange={(cityId, areaId) => setD((prev) => ({ ...prev, cityId, areaId }))}
                />
                <fieldset>
                  <legend className="mb-3 text-sm font-medium">How can it change hands?</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <MethodOption
                      label="Meet in person"
                      body="At a public place you both agree on."
                      checked={d.allowsMeetup}
                      onChange={(v) => set("allowsMeetup", v)}
                      invalid={!!errors.allowsMeetup}
                    />
                    <MethodOption
                      label="Ship it"
                      body="Shipping and its cost are agreed between you and the other reader."
                      checked={d.allowsShipping}
                      onChange={(v) => set("allowsShipping", v)}
                      invalid={!!errors.allowsMeetup}
                    />
                  </div>
                  {errors.allowsMeetup && (
                    <p role="alert" className="mt-2 text-[0.8125rem] text-brick">
                      {errors.allowsMeetup}
                    </p>
                  )}
                </fieldset>
                <Field
                  id="description"
                  label="A note for the next reader"
                  optional
                  error={errors.description}
                  hint={`${d.description.length}/${DESCRIPTION_MAX}. Why you loved it, any marks or missing pieces.`}
                >
                  {(a) => (
                    <Textarea
                      {...a}
                      rows={4}
                      maxLength={DESCRIPTION_MAX}
                      value={d.description}
                      onChange={(e) => set("description", e.target.value)}
                    />
                  )}
                </Field>

                <Summary draft={{ ...d, creditValue }} categories={categories} />
              </div>
            )}
          </div>

          {formError && (
            <Callout tone="brick" role="alert" className="mt-6">
              {formError}
            </Callout>
          )}

          <div className="mt-10 flex items-center justify-between gap-3">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => go(step - 1)} disabled={pending}>
                <ArrowLeft /> Back
              </Button>
            ) : (
              <span />
            )}
            {isLast ? (
              <Button size="lg" onClick={publish} disabled={pending}>
                {pending ? "Saving…" : mode === "create" ? "Put it on my shelf" : "Save changes"}
              </Button>
            ) : (
              <Button size="lg" onClick={next}>
                Continue <ArrowRight />
              </Button>
            )}
          </div>
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

function StepIntro({ title, lede }: { title: string; lede: string }) {
  return (
    <>
      <h1 id="listing-step-title" tabIndex={-1} className="type-h1 text-balance outline-none">
        {title}
      </h1>
      <p className="mt-3 type-lede">{lede}</p>
    </>
  );
}

function MethodOption({
  label,
  body,
  checked,
  onChange,
  invalid,
}: {
  label: string;
  body: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  invalid: boolean;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-card border bg-card p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sage",
        checked ? "border-ink" : "border-line hover:border-line-strong",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={invalid || undefined}
        className="mt-1 size-4 accent-ink"
      />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="mt-1 block text-sm text-ink-2">{body}</span>
      </span>
    </label>
  );
}

function Summary({ draft, categories }: { draft: ListingDraft; categories: CategoryOption[] }) {
  const category = categories.find((c) => c.id === draft.categoryId)?.name;
  return (
    <div className="rounded-card bg-paper-2 p-5 text-sm">
      <p className="type-kicker">Before you publish</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="text-ink-2">Book</dt>
        <dd className="min-w-0 break-words">
          <em className="font-serif text-base not-italic">{draft.title}</em> by {draft.author}
        </dd>
        <dt className="text-ink-2">Category</dt>
        <dd>{category}</dd>
        <dt className="text-ink-2">Condition</dt>
        <dd>{draft.condition && CONDITIONS.find((c) => c.value === draft.condition)?.label}</dd>
        <dt className="text-ink-2">Value</dt>
        <dd>{draft.creditValue != null && `${formatCredits(draft.creditValue)} credits`}</dd>
        <dt className="text-ink-2">Photos</dt>
        <dd>{draft.images.length}</dd>
      </dl>
    </div>
  );
}
