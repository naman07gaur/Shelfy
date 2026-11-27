import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { auth } from "./auth";
import { db } from "@/server/infra/db";

export { safeNextPath } from "@/lib/safe-next";

export type Actor = {
  userId: string;
  sessionId: string;
  role: "USER" | "ADMIN";
  name: string;
  emailVerified: boolean;
  handle: string | null;
  onboarded: boolean;
};

/**
 * The signed-in user for this request, read once per render (React cache).
 * Role and status always come from the database, never from the cookie.
 * Returns null for signed-out and suspended users.
 */
export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      role: true,
      status: true,
      emailVerified: true,
      profile: { select: { handle: true, onboardingCompletedAt: true } },
    },
  });
  if (!user || user.status === "SUSPENDED") return null;
  return {
    userId: user.id,
    sessionId: session.session.id,
    role: user.role,
    name: user.name,
    emailVerified: user.emailVerified,
    handle: user.profile?.handle ?? null,
    onboarded: Boolean(user.profile?.onboardingCompletedAt),
  };
});

/** For pages: the signed-in actor, or a redirect to log in and come back. */
export async function requireUser(returnTo: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/login?next=${encodeURIComponent(returnTo)}` as Route);
  return actor;
}

/** Where a signed-in user should land. */
export function homePathFor(actor: Pick<Actor, "handle" | "onboarded">): Route {
  if (!actor.onboarded || !actor.handle) return "/onboarding";
  return "/discover";
}
