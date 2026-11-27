import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading
        title="Lost your place?"
        body="Enter your email and we’ll send you a link to set a new password."
      />
      <ForgotPasswordForm />
      <p className="mt-8 text-center text-sm text-ink-2">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-sage underline-offset-4 hover:underline">
          Back to log in
        </Link>
      </p>
    </>
  );
}
