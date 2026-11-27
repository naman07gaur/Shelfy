/** Error codes from docs/API_SPEC.md. Services throw these; actions turn them into results. */
export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "EMAIL_UNVERIFIED"
  | "FORBIDDEN"
  | "SUSPENDED"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "DUPLICATE"
  | "OUT_OF_RANGE"
  | "INSUFFICIENT_CREDITS"
  | "LISTING_UNAVAILABLE"
  | "INVALID_STATE"
  | "INTERNAL";

export class ServiceError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public fieldErrors?: Partial<Record<string, string>>,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: { code: ErrorCode; message: string; fieldErrors?: Partial<Record<string, string>> };
    };

export function fail(
  code: ErrorCode,
  message: string,
  fieldErrors?: Partial<Record<string, string>>,
): ActionResult<never> {
  return { ok: false, error: { code, message, fieldErrors } };
}

/** Prisma unique-constraint violation (P2002), without importing Prisma's runtime types here. */
export function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" && e !== null && "code" in e && (e as { code: unknown }).code === "P2002"
  );
}
