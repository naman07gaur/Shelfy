"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { GenrePicker } from "@/components/profile/genre-picker";
import { LocationFields } from "@/components/profile/location-fields";
import { updateProfileAction } from "@/server/actions/profile";
import { BIO_MAX, profileUpdateSchema } from "@/lib/validation/profile";
import { toFieldErrors, type FieldErrors } from "@/lib/validation/auth";
import type { CategoryOption } from "@/server/services/categories";
import type { CityWithAreas } from "@/server/services/locations";
import type { OwnProfile } from "@/server/services/profiles";

export function ProfileForm({
  profile,
  categories,
  cities,
}: {
  profile: Pick<OwnProfile, "name" | "handle" | "bio" | "cityId" | "areaId" | "genreIds">;
  categories: CategoryOption[];
  cities: CityWithAreas[];
}) {
  const [genreIds, setGenreIds] = useState(profile.genreIds);
  const [bio, setBio] = useState(profile.bio);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = { ...Object.fromEntries(new FormData(form)), genreIds };
        const parsed = profileUpdateSchema.safeParse(data);
        const focusInvalid = () =>
          requestAnimationFrame(() =>
            form.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(),
          );
        if (!parsed.success) {
          setErrors(toFieldErrors(parsed.error));
          focusInvalid();
          return;
        }
        setErrors({});
        setFormError(null);
        startTransition(async () => {
          const r = await updateProfileAction(data);
          if (r.ok) {
            toast.success("Profile saved");
            router.refresh();
          } else {
            setErrors(r.error.fieldErrors ?? {});
            if (!r.error.fieldErrors) setFormError(r.error.message);
            focusInvalid();
          }
        });
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="name"
          label="Name"
          hint="Others see your first name and last initial."
          error={errors.name}
        >
          {(a) => <Input {...a} name="name" defaultValue={profile.name} autoComplete="name" />}
        </Field>
        <Field
          id="handle"
          label="Profile address"
          error={errors.handle}
          hint="Letters, numbers and hyphens."
        >
          {(a) => (
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-2"
              >
                /u/
              </span>
              <Input
                {...a}
                name="handle"
                defaultValue={profile.handle}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="pl-10"
              />
            </div>
          )}
        </Field>
      </div>

      <Field
        id="bio"
        label="About you"
        optional
        error={errors.bio}
        hint={`${bio.length}/${BIO_MAX}. What you read, what you’re looking for.`}
      >
        {(a) => (
          <Textarea
            {...a}
            name="bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={BIO_MAX}
            rows={3}
          />
        )}
      </Field>

      <LocationFields
        cities={cities}
        defaultCityId={profile.cityId}
        defaultAreaId={profile.areaId}
        errors={errors}
      />

      <div>
        <p id="genres-label" className="mb-3 text-sm font-medium">
          Favourite genres
        </p>
        <GenrePicker
          categories={categories}
          value={genreIds}
          onChange={setGenreIds}
          labelledBy="genres-label"
        />
        {errors.genreIds && <p className="mt-2 text-[0.8125rem] text-brick">{errors.genreIds}</p>}
      </div>

      {formError && (
        <Callout tone="brick" role="alert">
          {formError}
        </Callout>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}
