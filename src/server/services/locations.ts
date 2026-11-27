import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";

export type CityOption = { id: string; name: string; state: string };
export type AreaOption = { id: string; name: string };
export type CityWithAreas = CityOption & { areas: AreaOption[] };

/** Active launch cities. Reference data: cached for hours, tagged for admin edits. */
export async function listCities(): Promise<CityOption[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("locations");
  return db.city.findMany({
    where: { isActive: true },
    select: { id: true, name: true, state: true },
    orderBy: { name: "asc" },
  });
}

/** Cities with their active neighbourhoods, for city → area pickers. */
export async function listCitiesWithAreas(): Promise<CityWithAreas[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("locations");
  return db.city.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      state: true,
      areas: {
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });
}

/** Throws-free check used by services: is this an active city, and does the area belong to it? */
export async function validateLocation(cityId: string, areaId: string | null) {
  const city = await db.city.findFirst({
    where: { id: cityId, isActive: true },
    select: { id: true },
  });
  if (!city)
    return { ok: false as const, field: "cityId", message: "Choose a city from the list." };
  if (areaId) {
    const area = await db.area.findFirst({
      where: { id: areaId, cityId, isActive: true },
      select: { id: true },
    });
    if (!area)
      return {
        ok: false as const,
        field: "areaId",
        message: "Choose a neighbourhood in that city.",
      };
  }
  return { ok: true as const };
}
