"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Kicker } from "@/components/layout/section-heading";
import { GenrePicker } from "@/components/profile/genre-picker";
import { LocationFields } from "@/components/profile/location-fields";
import {
  finishOnboardingAction,
  saveGenresAction,
  saveLocationAction,
} from "@/server/actions/profile";
import type { CategoryOption } from "@/server/services/categories";
import type { CityWithAreas } from "@/server/services/locations";

type Props = {
  firstName: string;
  categories: CategoryOption[];
  cities: CityWithAreas[];
  initial: { genreIds: string[]; cityId: string | null; areaId: string | null };
};

const STEPS = ["Welcome", "What you read", "Where you are", "All set"] as const;

export function OnboardingFlow({ firstName, categories, cities, initial }: Props) {
  const [step, setStep] = useState(0);
  const [genreIds, setGenreIds] = useState(initial.genreIds);
  const [location, setLocation] = useState({ cityId: initial.cityId, areaId: initial.areaId });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const go = (n: number) => {
    setFormError(null);
    setErrors({});
    setStep(n);
    requestAnimationFrame(() => document.getElementById("onboarding-title")?.focus());
  };

  const finish = (then: "discover" | "list" = "discover") =>
    startTransition(() => finishOnboardingAction(then));

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-10 flex items-center justify-between gap-4">
        <Kicker className="flex-1">
          {String(step + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")} ·{" "}
          {STEPS[step]}
        </Kicker>
        {step < STEPS.length - 1 && (
          <Button variant="link" size="sm" onClick={() => finish()} disabled={pending}>
            Skip for now
          </Button>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={step}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
          aria-labelledby="onboarding-title"
        >
          {step === 0 && (
            <>
              <h1 id="onboarding-title" tabIndex={-1} className="type-h1 text-balance outline-none">
                Welcome to Shelfy, {firstName}.
              </h1>
              <p className="mt-4 type-lede">
                Shelfy keeps good books moving between readers nearby. Two quick questions help us
                show you the right books and the right people. You can change both later.
              </p>
              <Button size="lg" className="mt-10" onClick={() => go(1)}>
                Let’s go <ArrowRight />
              </Button>
            </>
          )}

          {step === 1 && (
            <>
              <h1 id="onboarding-title" tabIndex={-1} className="type-h1 text-balance outline-none">
                What do you like to read?
              </h1>
              <p id="genres-label" className="mt-4 mb-8 type-lede">
                We’ll put these first when you browse.
              </p>
              <GenrePicker
                categories={categories}
                value={genreIds}
                onChange={setGenreIds}
                labelledBy="genres-label"
              />
              {formError && (
                <Callout tone="brick" role="alert" className="mt-6">
                  {formError}
                </Callout>
              )}
              <StepNav
                pending={pending}
                onBack={() => go(0)}
                onNext={() =>
                  startTransition(async () => {
                    const r = await saveGenresAction({ genreIds });
                    if (r.ok) go(2);
                    else setFormError(r.error.message);
                  })
                }
              />
            </>
          )}

          {step === 2 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget)) as {
                  cityId: string;
                  areaId?: string;
                };
                startTransition(async () => {
                  const r = await saveLocationAction(data);
                  if (r.ok) {
                    setLocation({ cityId: data.cityId, areaId: data.areaId || null });
                    go(3);
                  } else {
                    setErrors(r.error.fieldErrors ?? {});
                    if (!r.error.fieldErrors) setFormError(r.error.message);
                  }
                });
              }}
            >
              <h1 id="onboarding-title" tabIndex={-1} className="type-h1 text-balance outline-none">
                Where do you swap books?
              </h1>
              <p className="mt-4 mb-8 type-lede">
                Pick your neighbourhood so nearby readers can find your books. We show only the
                neighbourhood and a rough distance, never your address.
              </p>
              <LocationFields
                cities={cities}
                defaultCityId={location.cityId}
                defaultAreaId={location.areaId}
                errors={errors}
              />
              {formError && (
                <Callout tone="brick" role="alert" className="mt-6">
                  {formError}
                </Callout>
              )}
              <StepNav pending={pending} onBack={() => go(1)} submit />
            </form>
          )}

          {step === 3 && (
            <>
              <h1 id="onboarding-title" tabIndex={-1} className="type-h1 text-balance outline-none">
                Your shelf is ready.
              </h1>
              <p className="mt-4 type-lede">
                See what readers near you are sharing, or put a book you’ve finished on your shelf.
                When another reader takes it, you earn credits for your next read.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={() => finish()} disabled={pending}>
                  {pending ? "One moment…" : "Discover books"} <ArrowRight />
                </Button>
                <Button size="lg" variant="ghost" onClick={() => finish("list")} disabled={pending}>
                  List my first book
                </Button>
              </div>
            </>
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

function StepNav({
  pending,
  onBack,
  onNext,
  submit,
}: {
  pending: boolean;
  onBack: () => void;
  onNext?: () => void;
  submit?: boolean;
}) {
  return (
    <div className="mt-10 flex items-center justify-between gap-3">
      <Button variant="ghost" onClick={onBack} disabled={pending} type="button">
        <ArrowLeft /> Back
      </Button>
      <Button
        size="lg"
        type={submit ? "submit" : "button"}
        onClick={submit ? undefined : onNext}
        disabled={pending}
      >
        {pending ? "Saving…" : "Continue"} <ArrowRight />
      </Button>
    </div>
  );
}
