import "server-only";
import { notFound } from "next/navigation";
import { db } from "@/server/infra/db";
import { getActor } from "./session";

/** For admin pages: non-admins (and signed-out visitors) get a plain 404, so the area isn't advertised. */
export async function requireAdminPage() {
  const actor = await getActor();
  if (!actor) notFound();
  const u = await db.user.findUnique({
    where: { id: actor.userId },
    select: { role: true, status: true },
  });
  if (u?.role !== "ADMIN" || u.status !== "ACTIVE") notFound();
  return actor;
}
