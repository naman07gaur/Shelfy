/**
 * Security-related limits. Business numbers live in business-defaults.ts;
 * these are technical guards and can change without product sign-off.
 */

export const PASSWORD_RULES = { minLength: 8, maxLength: 128 } as const;

export const SESSION_RULES = {
  /** Sessions last 30 days and slide forward at most once a day. */
  expiresInSeconds: 60 * 60 * 24 * 30,
  updateAgeSeconds: 60 * 60 * 24,
  verificationLinkSeconds: 60 * 60 * 24,
  resetLinkSeconds: 60 * 60,
} as const;

export type RateRule = { max: number; windowSeconds: number };

/** App-level limits, applied in server actions and route handlers (src/server/infra/rate-limit.ts). */
export const RATE_LIMITS = {
  signUpPerIp: { max: 5, windowSeconds: 60 * 60 },
  logInPerIp: { max: 30, windowSeconds: 15 * 60 },
  logInPerEmail: { max: 8, windowSeconds: 15 * 60 },
  passwordResetPerIp: { max: 10, windowSeconds: 60 * 60 },
  passwordResetPerEmail: { max: 3, windowSeconds: 60 * 60 },
  verificationResendPerEmail: { max: 3, windowSeconds: 15 * 60 },
  changePasswordPerUser: { max: 5, windowSeconds: 15 * 60 },
  avatarUploadPerUser: { max: 10, windowSeconds: 60 * 60 },
  listingImageUploadPerUser: { max: 60, windowSeconds: 60 * 60 },
  listingWritePerUser: { max: 30, windowSeconds: 60 * 60 },
  wishlistWritePerUser: { max: 60, windowSeconds: 60 * 60 },
  exchangeRequestPerUser: { max: 20, windowSeconds: 60 * 60 },
  messagePerUser: { max: 60, windowSeconds: 10 * 60 },
  reportPerUser: { max: 10, windowSeconds: 60 * 60 },
  profileUpdatePerUser: { max: 30, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateRule>;

/** Better Auth's own limiter for direct HTTP calls to /api/auth/* (paths relative to /api/auth). */
export const AUTH_ENDPOINT_LIMITS = {
  default: { max: 60, windowSeconds: 60 },
  "/sign-in/email": { max: 10, windowSeconds: 60 },
  "/sign-up/email": { max: 5, windowSeconds: 60 * 60 },
  "/request-password-reset": { max: 5, windowSeconds: 60 * 60 },
  "/reset-password": { max: 10, windowSeconds: 60 * 60 },
  "/send-verification-email": { max: 3, windowSeconds: 15 * 60 },
  "/change-password": { max: 5, windowSeconds: 15 * 60 },
} as const satisfies Record<string, RateRule>;

export const AVATAR_RULES = {
  maxBytes: 5 * 1024 * 1024,
  /** Output size in px (square, WebP). */
  size: 320,
  acceptedFormats: ["jpeg", "png", "webp"] as const,
  maxInputPixels: 40_000_000,
} as const;

export const LISTING_IMAGE_RULES = {
  acceptedFormats: ["jpeg", "png", "webp"] as const,
  maxInputPixels: 50_000_000,
  /** Longest edge in px for each stored size. */
  sizes: { large: 1600, medium: 800, thumb: 360 } as const,
  /** Staged (not yet attached) photos a user may hold at once; abandoned ones are cleaned up. */
  maxStagedPerUser: 40,
  stagedTtlHours: 24,
} as const;
