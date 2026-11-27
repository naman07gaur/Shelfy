import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ResendVerificationForm } from "@/components/auth/auth-forms";
import { FormSkeleton } from "@/components/auth/auth-gates";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { getActor, homePathFor } from "@/server/auth/session";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

/**
 * Better Auth sends the emailed link to /api/auth/verify-email, which marks the
 * address verified, signs the reader in and redirects here (or adds ?error=…).
 */
async function VerifyBody({
  searchParams,
}: {
  searchParams: PageProps<"/verify-email">["searchParams"];
}) {
  const { error } = await searchParams;
  const actor = await getActor();

  if (!error && actor?.emailVerified) {
    return (
      <div className="space-y-6" role="status">
        <span className="grid size-12 place-items-center rounded-full bg-sage-tint text-sage">
          <CheckCircle2 className="size-6" strokeWidth={1.6} />
        </span>
        <AuthHeading
          title="You’re in."
          body={`Thanks, ${actor.name.split(" ")[0]}. Your email is confirmed. Let’s set up your shelf.`}
        />
        <Button asChild size="lg" className="w-full">
          <Link href={homePathFor(actor)}>
            {actor.onboarded ? "Go to your profile" : "Set up my shelf"}
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <AuthHeading
        title={error ? "That link didn’t work." : "Confirm your email."}
        body={
          error
            ? "It may have expired (links last 24 hours) or already been used. Enter your email and we’ll send a fresh one."
            : "Lost the email? Enter your address and we’ll send a new confirmation link."
        }
      />
      {error && (
        <Callout tone="clay" className="mb-6">
          Already confirmed?{" "}
          <Link href="/login" className="font-medium underline underline-offset-2">
            Log in
          </Link>{" "}
          instead.
        </Callout>
      )}
      <ResendVerificationForm />
    </>
  );
}

export default function VerifyEmailPage(props: PageProps<"/verify-email">) {
  return (
    <Suspense fallback={<FormSkeleton fields={1} />}>
      <VerifyBody searchParams={props.searchParams} />
    </Suspense>
  );
}
