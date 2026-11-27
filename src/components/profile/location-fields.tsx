"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import type { CityWithAreas } from "@/server/services/locations";

/** City → neighbourhood pickers. The neighbourhood resets when the city changes. */
export function LocationFields({
  cities,
  defaultCityId,
  defaultAreaId,
  errors,
  areaRequired = false,
  onChange,
}: {
  cities: CityWithAreas[];
  defaultCityId: string | null;
  defaultAreaId: string | null;
  errors: { cityId?: string; areaId?: string };
  /** Listings need a neighbourhood; profiles don't. */
  areaRequired?: boolean;
  onChange?: (cityId: string, areaId: string | null) => void;
}) {
  const [cityId, setCityId] = useState(defaultCityId ?? "");
  const [areaId, setAreaId] = useState(defaultAreaId ?? "");
  const areas = cities.find((c) => c.id === cityId)?.areas ?? [];

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field id="cityId" label="City" error={errors.cityId}>
        {(a) => (
          <Select
            {...a}
            name="cityId"
            value={cityId}
            onChange={(e) => {
              setCityId(e.target.value);
              setAreaId("");
              onChange?.(e.target.value, null);
            }}
          >
            <option value="" disabled>
              Choose your city
            </option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        id="areaId"
        label="Neighbourhood"
        optional={!areaRequired}
        hint="Others see only this, never an address."
        error={errors.areaId}
      >
        {(a) => (
          <Select
            {...a}
            name="areaId"
            value={areaId}
            onChange={(e) => {
              setAreaId(e.target.value);
              onChange?.(cityId, e.target.value || null);
            }}
            disabled={!cityId}
          >
            <option value="" disabled={areaRequired}>
              {cityId ? "Choose a neighbourhood" : "Choose a city first"}
            </option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}
