import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeading } from "@/components/auth/auth-heading";
import { SignUpForm } from "@/components/auth/auth-forms";
import { RedirectIfSignedIn } from "@/components/auth/auth-gates";
import { listCities } from "@/server/services/locations";

export const metadata: Metadata = { title: "Join Shelfy" };

export default async function SignupPage() {
  const cities = await listCities();
  return (
    <>
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <AuthHeading
        title={
          <>
            Give your books <em className="text-sage">another story.</em>
          </>
        }
        body="Join readers keeping good books in circulation. It’s free."
      />
      <SignUpForm cities={cities} />
      <p className="mt-8 text-center text-sm text-ink-2">
        Already a reader here?{" "}
        <Link href="/login" className="font-medium text-sage underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </>
  );
}
