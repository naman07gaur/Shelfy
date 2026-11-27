import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { getActor, homePathFor } from "@/server/auth/session";

/** Sends signed-in readers away from log-in/sign-up. Render inside <Suspense fallback={null}>. */
export async function RedirectIfSignedIn() {
  const actor = await getActor();
  if (actor) redirect(homePathFor(actor));
  return null;
}

export function FormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div className="space-y-5" aria-hidden>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-12 w-full rounded-[10px]" />
        </div>
      ))}
      <Skeleton className="h-13 w-full rounded-full" />
    </div>
  );
}
