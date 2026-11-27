import { sent, lastEmailTo, linkIn } from "../helpers/email-capture";
import { beforeAll, describe, expect, it } from "vitest";
import { isAPIError } from "better-auth/api";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/infra/db";
import { setSignupCity } from "@/server/services/profiles";

const run = Date.now().toString(36);
const emailFor = (tag: string) => `${tag}-${run}@example.test`;

async function errorCode(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (isAPIError(e)) return (e.body as { code?: string } | undefined)?.code;
    throw e;
  }
  return "NO_ERROR";
}

async function signUp(email: string, password = "correct horse battery") {
  return auth.api.signUpEmail({
    body: { name: "Asha Rao", email, password, callbackURL: "/verify-email" },
  });
}

async function verify(email: string) {
  const token = new URL(linkIn(lastEmailTo(email))).searchParams.get("token")!;
  await auth.api.verifyEmail({ query: { token } });
}

let cityId: string;
beforeAll(async () => {
  cityId = (await db.city.findFirstOrThrow({ where: { slug: "bengaluru" } })).id;
});

describe("sign-up and email verification", () => {
  const email = emailFor("asha");

  it("creates an unverified user, a profile with a handle, and sends a verification link", async () => {
    const result = await signUp(email);
    expect(result.token).toBeNull(); // no session until the email is confirmed
    await setSignupCity(result.user.id, cityId);

    const user = await db.user.findUniqueOrThrow({
      where: { email },
      include: { profile: true },
    });
    expect(user.emailVerified).toBe(false);
    expect(user.role).toBe("USER");
    expect(user.profile?.handle).toMatch(/^asha-rao/);
    expect(user.profile?.cityId).toBe(cityId);

    const message = lastEmailTo(email);
    expect(message?.subject).toMatch(/confirm your email/i);
    expect(linkIn(message)).toContain("/api/auth/verify-email?token=");
  });

  it("refuses to sign in before verification and re-sends the link", async () => {
    const before = sent.length;
    expect(
      await errorCode(auth.api.signInEmail({ body: { email, password: "correct horse battery" } })),
    ).toBe("EMAIL_NOT_VERIFIED");
    expect(sent.length).toBe(before + 1);
  });

  it("verifies the email from the emailed link, then signs in with a database session", async () => {
    await verify(email);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(true);

    const result = await auth.api.signInEmail({
      body: { email, password: "correct horse battery" },
    });
    expect(result.token).toBeTruthy();
    expect(await db.session.count({ where: { userId: result.user.id } })).toBeGreaterThan(0);
  });

  it("rejects a wrong password with a generic error", async () => {
    expect(
      await errorCode(auth.api.signInEmail({ body: { email, password: "wrong password!" } })),
    ).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect(
      await errorCode(
        auth.api.signInEmail({ body: { email: emailFor("nobody"), password: "whatever123" } }),
      ),
    ).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("treats a duplicate sign-up like a new one, without creating a user, and warns the owner", async () => {
    const result = await signUp(email, "another password 1");
    expect(result.token).toBeNull();
    expect(await db.user.count({ where: { email } })).toBe(1);
    expect(lastEmailTo(email)?.subject).toMatch(/already have a shelfy account/i);
    // The fake user id from the duplicate response doesn't touch any profile.
    await setSignupCity(result.user.id, cityId);
  });

  it("never lets sign-up set a role", async () => {
    const adminEmail = emailFor("sneaky");
    await auth.api
      .signUpEmail({
        body: {
          name: "Sneaky",
          email: adminEmail,
          password: "correct horse battery",
          role: "ADMIN",
        } as never,
      })
      .catch(() => null);
    const user = await db.user.findUnique({ where: { email: adminEmail } });
    if (user) expect(user.role).toBe("USER");
  });
});

describe("password reset", () => {
  const email = emailFor("reset");

  it("resets the password from the emailed link and revokes existing sessions", async () => {
    await signUp(email, "original password");
    await verify(email);
    const { user } = await auth.api.signInEmail({ body: { email, password: "original password" } });
    // One session from confirming the email (auto sign-in), one from logging in.
    expect(await db.session.count({ where: { userId: user.id } })).toBe(2);

    await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
    const link = linkIn(lastEmailTo(email));
    expect(link).toMatch(/\/api\/auth\/reset-password\/[^/?]+\?callbackURL=/);
    const token = new URL(link).pathname.split("/").at(-1)!;

    await auth.api.resetPassword({ body: { newPassword: "brand new password", token } });
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);

    expect(
      await errorCode(auth.api.signInEmail({ body: { email, password: "original password" } })),
    ).toBe("INVALID_EMAIL_OR_PASSWORD");
    await expect(
      auth.api.signInEmail({ body: { email, password: "brand new password" } }),
    ).resolves.toMatchObject({ user: { email } });

    // Tokens are single-use.
    expect(
      await errorCode(auth.api.resetPassword({ body: { newPassword: "third password!", token } })),
    ).toBe("INVALID_TOKEN");
  });

  it("answers the same way for unknown emails and sends nothing", async () => {
    const before = sent.length;
    await expect(
      auth.api.requestPasswordReset({
        body: { email: emailFor("ghost"), redirectTo: "/reset-password" },
      }),
    ).resolves.toBeTruthy();
    expect(sent.length).toBe(before);
  });
});

describe("suspension", () => {
  it("blocks sign-in for suspended accounts", async () => {
    const email = emailFor("suspended");
    await signUp(email);
    await verify(email);
    await db.user.update({ where: { email }, data: { status: "SUSPENDED" } });
    expect(
      await errorCode(auth.api.signInEmail({ body: { email, password: "correct horse battery" } })),
    ).toBe("ACCOUNT_SUSPENDED");
  });
});
