import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";

export type CategoryOption = { id: string; slug: string; name: string };

export async function listCategories(): Promise<CategoryOption[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("categories");
  return db.bookCategory.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, name: true },
    orderBy: { sortOrder: "asc" },
  });
}
