# Shelfy — Deployment & Operations

> **Deploying on AWS with Docker?** Follow [DEPLOY_AWS.md](DEPLOY_AWS.md) step by step. This page is
> the general reference (settings, crons, monitoring, money integrity, security).

Shelfy is one Next.js app plus one PostgreSQL database, an SMTP account for auth email,
and (recommended) an S3-compatible bucket for photos. Any Node 22 host works; the notes
below use **Vercel + Neon (or Supabase) Postgres + Cloudflare R2 + Resend** as the example.

## 1. Production checklist

| ✓ | Item | How |
|---|---|---|
| ☐ | Node 22 | `.node-version`; Vercel: Project → Settings → Node.js Version 22.x |
| ☐ | PostgreSQL 16+ with `pg_trgm` and `unaccent` available | Neon/Supabase/RDS all allow both (`CREATE EXTENSION` runs in the migrations) |
| ☐ | `DATABASE_URL` | Pooled connection string. On Neon use the pooled URL with `?sslmode=require` |
| ☐ | `APP_URL` | Exact public origin, `https://…` (enables HSTS + `upgrade-insecure-requests`) |
| ☐ | `BETTER_AUTH_SECRET` | `openssl rand -base64 32`; the app refuses to start in production without it |
| ☐ | `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `SMTP_SECURE` / `EMAIL_FROM` | e.g. Resend SMTP: `smtp.resend.com`, port 465, `SMTP_SECURE=true`, user `resend`, password = API key. Verify the sending domain (SPF/DKIM) |
| ☐ | `STORAGE_DRIVER=s3` + `S3_*` | On AWS leave the keys empty to use the EC2 instance role. Local disk does **not** survive redeploys on serverless hosts. R2: `S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`, `S3_REGION=auto` |
| ☐ | `STORAGE_PUBLIC_URL` (optional) | Public bucket/CDN origin for photos; also added to the CSP `img-src` automatically. Without it photos are served through `/media/*` |
| ☐ | `CRON_SECRET` | `openssl rand -hex 24`. Vercel sends it automatically to the crons in `vercel.json` |
| ☐ | `SHOW_DEMO_CONTENT=false` | Read at **build** time; rebuild after changing it |
| ☐ | `CONTACT_EMAIL` | Shown on /contact once you have an inbox |
| ☐ | `LOG_LEVEL` (optional) | `info` by default in production |
| ☐ | Legal pages reviewed | `/terms` and `/privacy` are marked as drafts until a lawyer reviews them |
| ☐ | First admin | After signing up and confirming your email: `pnpm admin:grant you@example.com` |

Never set `RATE_LIMIT_DISABLED` in production (it's ignored there anyway).

## 2. First deploy

```bash
# with production env vars in your shell (or a .env you don't commit)
pnpm install --frozen-lockfile
pnpm db:deploy          # apply all migrations (never `migrate dev` / `reset` against production)
pnpm db:seed            # reference data: categories, cities/areas, valuation rule v1, config, packages
pnpm build              # needs the database (sign-up prerenders the city list)
pnpm start              # or let the platform run `next start`
pnpm admin:grant you@example.com
```

On Vercel: set the env vars, set the build command to `pnpm db:deploy && pnpm build`, and run
`pnpm db:seed` once from your machine against the production `DATABASE_URL`.
**Never run `pnpm db:seed:demo` against production**; it refuses when `NODE_ENV=production`.

## 3. Scheduled jobs

All three are idempotent and protected by `Authorization: Bearer $CRON_SECRET`
(they return 403 if `CRON_SECRET` isn't set). `vercel.json` schedules them hourly.

| Route | Does |
|---|---|
| `/api/cron/expire-exchanges` | Unanswered requests/swaps past their expiry → Expired; held credits returned |
| `/api/cron/auto-complete` | Exchanges 7 days (config) after the first confirmation, not disputed → Completed; credits move |
| `/api/cron/cleanup-uploads` | Deletes photos uploaded for listings that were never published (24 h) |

Elsewhere, call them from any scheduler, e.g. `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://shelfy.app/api/cron/auto-complete`.

## 4. Health, logs, errors

- `GET /api/health` → `{ ok: true }` after a database ping (503 otherwise). Point uptime checks here.
- Logs are structured JSON on stdout (pino), with passwords, tokens, emails, cookies and
  auth headers redacted. Server errors caught by Next.js are logged by `src/instrumentation.ts`
  (`onRequestError`) with the route and digest; users see the digest as a reference code.
- **Error tracking:** to add Sentry (or similar), install `@sentry/nextjs`, follow its Next.js
  setup, and call `Sentry.captureRequestError` inside `onRequestError` in `src/instrumentation.ts`.
  The CSP will need the Sentry ingest origin in `connect-src` (see `next.config.ts`).

## 5. Money integrity

- `pnpm wallet:reconcile` proves every wallet equals the sum of its ledger (exit code 1 if not).
  Run it after deploys and on a schedule; the admin Ledger page shows the same check live.
- Balances can only change through the append-only ledger (enforced by database triggers), so
  there is no supported way to "fix" a balance except an audited admin adjustment.
- `pnpm wallet:backfill-starter` grants missing starter credits (idempotent).

## 6. Backups & migrations

- Enable point-in-time recovery on the database (Neon/Supabase/RDS all offer it).
- Migrations are forward-only SQL in `prisma/migrations/`. Before a release, run them against a
  copy (`pnpm db:deploy` with the copy's `DATABASE_URL`); the full set was dry-run on an empty
  database in Phase 9, including validating every constraint.
- Ledger, audit-log, message and exchange-timeline tables reject UPDATE/DELETE by design.
  Users with history can't be hard-deleted; suspend them instead.

## 7. Security posture (summary)

- Better Auth email + password, required email verification, DB sessions (30 days),
  httpOnly SameSite=Lax cookies, password reset revokes all sessions.
- Rate limits on sign-up, log-in, password reset, verification, uploads, listing writes,
  requests, messages, wishlist and reports (Postgres fixed window) plus Better Auth's own
  limiter on `/api/auth/*`. **Client IP comes from `x-forwarded-for`, which is trustworthy only
  behind a proxy that overwrites it (Vercel does).** Configure your proxy accordingly elsewhere.
- Security headers on every response: CSP (no third-party scripts, no framing, no eval),
  `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, Permissions-Policy, COOP, HSTS on https.
- All authorization happens in services (owner/participant/admin checks); admin role is read
  from the database on every admin call and can only be granted by `pnpm admin:grant`.
- User content is plain text everywhere (React escapes it; there is no HTML rendering).
- Uploads: size-limited, format sniffed from bytes, re-encoded to WebP, EXIF/GPS stripped.
- Covered by `tests/e2e/security.spec.ts`, `tests/unit/input-fuzz.test.ts` and the authorization tests.
