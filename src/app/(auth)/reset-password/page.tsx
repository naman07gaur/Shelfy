import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { FormSkeleton } from "@/components/auth/auth-gates";
import { Callout } from "@/components/ui/callout";

export const metadata: Metadata = { title: "Set a new password" };

/**
 * The emailed link goes to /api/auth/reset-password/<token>, which checks the token
 * and redirects here with ?token=… (or ?error=INVALID_TOKEN).
 */
async function ResetBody({
  searchParams,
}: {
  searchParams: PageProps<"/reset-password">["searchParams"];
}) {
  const { token, error } = await searchParams;
  if (typeof token !== "string" || !token || error) {
    return (
      <Callout tone="clay" role="alert" className="space-y-2">
        <p>This reset link has expired or was already used. Links work for one hour.</p>
        <p>
          <Link href="/forgot-password" className="font-medium underline underline-offset-2">
            Send me a new link
          </Link>
        </p>
      </Callout>
    );
  }
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <>
      <AuthHeading
        title="Set a new password."
        body="Choose something you haven’t used before. You’ll be signed out everywhere else."
      />
      <Suspense fallback={<FormSkeleton />}>
        <ResetBody searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
