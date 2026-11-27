import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { auth } from "@/server/auth/auth";
import type { ActionResult, ErrorCode } from "@/server/services/errors";
import { db } from "./db";

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  OUT_OF_RANGE: 400,
  UNAUTHENTICATED: 401,
  EMAIL_UNVERIFIED: 403,
  FORBIDDEN: 403,
  SUSPENDED: 403,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  DUPLICATE: 409,
  RATE_LIMITED: 429,
};

export function jsonError(code: ErrorCode, message: string, headers?: HeadersInit) {
  const body: ActionResult<never> = { ok: false, error: { code, message } };
  return NextResponse.json(body, { status: STATUS[code] ?? 500, headers });
}

export function jsonOk<T>(data: T) {
  const body: ActionResult<T> = { ok: true, data };
  return NextResponse.json(body);
}

/**
 * For mutating route handlers: same-origin request from a signed-in, active user.
 * Returns the user id, or a ready-made error response.
 */
export async function requireRouteUser(
  req: NextRequest,
): Promise<{ userId: string } | { response: NextResponse }> {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== new URL(env.APP_URL).host)
    return { response: jsonError("FORBIDDEN", "Cross-site request refused.") };
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return { response: jsonError("UNAUTHENTICATED", "Log in to upload photos.") };
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { status: true },
  });
  if (user?.status !== "ACTIVE")
    return { response: jsonError("SUSPENDED", "This account can’t upload photos.") };
  return { userId: session.user.id };
}

/** Reads one file field, refusing bodies over `maxBytes` before buffering when possible. */
export async function readUploadedFile(req: NextRequest, field: string, maxBytes: number) {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > maxBytes + 64 * 1024)
    return { error: `Use an image under ${Math.floor(maxBytes / 1024 / 1024)} MB.` } as const;
  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get(field);
  } catch {
    return { error: "Send the photo as form data." } as const;
  }
  if (!(file instanceof File)) return { error: "Choose a photo to upload." } as const;
  return { buffer: Buffer.from(await file.arrayBuffer()) } as const;
}

/** Cron routes: `Authorization: Bearer <CRON_SECRET>`. Disabled entirely without a secret. */
export function cronGuard(req: NextRequest): NextResponse | null {
  if (!env.CRON_SECRET) return jsonError("FORBIDDEN", "Cron is disabled: set CRON_SECRET.");
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return jsonError("UNAUTHENTICATED", "Bad cron secret.");
  return null;
}
