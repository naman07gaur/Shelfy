import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { env } from "@/config/env";
import { AUTH_ENDPOINT_LIMITS, PASSWORD_RULES, SESSION_RULES } from "@/config/security";
import { db } from "@/server/infra/db";
import { email } from "@/server/infra/email";
import {
  existingAccountMessage,
  resetPasswordMessage,
  verifyEmailMessage,
} from "@/server/infra/email/templates";
import { createProfileForUser } from "@/server/services/profiles";
import { grantStarterCredits } from "@/server/services/wallet";
import { logError } from "@/server/infra/logger";

const { default: defaultLimit, ...pathLimits } = AUTH_ENDPOINT_LIMITS;

/**
 * Better Auth: email + password, database sessions, required email verification.
 * The UI talks to it through server actions (src/server/actions/auth.ts); the
 * /api/auth/* handler serves the email links and direct client calls.
 */
export const auth = betterAuth({
  appName: "Shelfy",
  baseURL: env.APP_URL,
  secret: env.BETTER_AUTH_SECRET ?? "dev-only-secret-do-not-use-in-production-000",
  database: prismaAdapter(db, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: PASSWORD_RULES.minLength,
    maxPasswordLength: PASSWORD_RULES.maxLength,
    resetPasswordTokenExpiresIn: SESSION_RULES.resetLinkSeconds,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await email.send(resetPasswordMessage(user.email, user.name, url));
    },
    // Sign-up with a taken email looks identical to a new sign-up (no account enumeration);
    // the real owner gets a heads-up instead.
    onExistingUserSignUp: async ({ user }) => {
      await email.send(
        existingAccountMessage(
          user.email,
          user.name,
          `${env.APP_URL}/login`,
          `${env.APP_URL}/forgot-password`,
        ),
      );
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: SESSION_RULES.verificationLinkSeconds,
    sendVerificationEmail: async ({ user, url }) => {
      await email.send(verifyEmailMessage(user.email, user.name, url));
    },
    // Decision 8.1: starter credits once the email is confirmed (idempotent: promo:signup:<userId>).
    afterEmailVerification: async (user) => {
      await grantStarterCredits(user.id).catch((e) =>
        logError(e, "starter credits failed", { id: user.id }),
      );
    },
  },

  session: {
    expiresIn: SESSION_RULES.expiresInSeconds,
    updateAge: SESSION_RULES.updateAgeSeconds,
  },

  rateLimit: {
    enabled: !env.RATE_LIMIT_DISABLED,
    storage: "database",
    window: defaultLimit.windowSeconds,
    max: defaultLimit.max,
    customRules: Object.fromEntries(
      Object.entries(pathLimits).map(([path, r]) => [
        path,
        { window: r.windowSeconds, max: r.max },
      ]),
    ),
  },

  advanced: {
    cookiePrefix: "shelfy",
  },

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await createProfileForUser(user.id, user.name);
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { status: true },
          });
          if (user?.status === "SUSPENDED") {
            throw new APIError("FORBIDDEN", {
              code: "ACCOUNT_SUSPENDED",
              message: "This account is suspended.",
            });
          }
        },
      },
    },
  },

  plugins: [nextCookies()], // must stay last
});
