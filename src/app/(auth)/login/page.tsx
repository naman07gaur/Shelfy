import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeading } from "@/components/auth/auth-heading";
import { LogInForm } from "@/components/auth/auth-forms";
import { FormSkeleton, RedirectIfSignedIn } from "@/components/auth/auth-gates";
import { Callout } from "@/components/ui/callout";
import { safeNextPath } from "@/server/auth/session";

export const metadata: Metadata = { title: "Log in" };

async function LogInWithParams({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  return (
    <>
      {params.reset === "1" && (
        <Callout tone="sage" role="status" className="mb-6">
          Password updated. Log in with your new password.
        </Callout>
      )}
      <LogInForm next={next} />
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <AuthHeading title="Welcome back." body="Your shelf missed you." />
      <Suspense fallback={<FormSkeleton />}>
        <LogInWithParams searchParams={props.searchParams} />
      </Suspense>
      <p className="mt-8 text-center text-sm text-ink-2">
        New to Shelfy?{" "}
        <Link href="/signup" className="font-medium text-sage underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
