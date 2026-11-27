# Shelfy — Technical Architecture

## 1. Shape: a modular monolith

A single Next.js application with strict internal layering. No microservices.

```
┌──────────────────────────────────────────────────────────────┐
│ app/ (routes, RSC pages, layouts)       ← UI only            │
│   └─ calls server actions / route handlers                   │
├──────────────────────────────────────────────────────────────┤
│ server/actions/  thin: auth session → zod parse → service    │
│ app/api/         route handlers: auth, uploads, cron, health │
├──────────────────────────────────────────────────────────────┤
│ server/services/ business logic, authorization, DB txns      │
│   listings · valuation · wallet · exchanges · matching ·     │
│   messaging · notifications · reviews · reports · admin ·    │
│   search · locations · users                                 │
├──────────────────────────────────────────────────────────────┤
│ server/domain/   PURE functions, no I/O (fully unit-tested)  │
│   valuation · exchange state machine · normalization ·       │
│   distance · credit math                                     │
├──────────────────────────────────────────────────────────────┤
│ server/infra/    prisma client · storage adapter · email     │
│                  adapter · rate limiter · logger             │
└──────────────────────────────────────────────────────────────┘
                     PostgreSQL 16 · Object storage
```

Rules:
- UI components never import Prisma or services directly. Pages (RSC) call read-side service functions; client components call server actions.
- Every service function takes an explicit `actor` (`{ userId, role }` or `system`) and performs its own authorization. Authorization never lives only in middleware or the UI.
- `domain/` has zero dependencies on Next, Prisma, or the environment.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router, latest stable at setup), React, TypeScript `strict` | SSR/RSC for discover & book pages (SEO, fast mobile first paint) |
| Styling | Tailwind CSS v4 with CSS-variable tokens | Tokens defined once in `globals.css` and mirrored in Tailwind theme |
| Components | shadcn/ui (Radix primitives), **restyled** to Shelfy tokens | Accessible primitives without a stock look |
| Motion | `motion` (Framer Motion) | Page/modal/card motion; `useReducedMotion` respected globally |
| DB / ORM | PostgreSQL 16 + Prisma | Relational integrity, migrations; raw SQL migrations for CHECK constraints, partial indexes, FTS |
| Auth | **Better Auth** (email + password, DB sessions, Prisma adapter) | First-class email/password, verification & reset flows; Auth.js credentials provider is limited (no DB sessions for credentials) |
| Validation | Zod (shared schemas client + server) | One source of truth for input rules |
| Storage | `StorageAdapter` interface → `LocalDiskStorage` (dev), `S3Storage` (prod; Cloudflare R2 or S3) | Provider swappable |
| Images | `sharp` server-side: re-encode to WebP, strip EXIF, 3 sizes; `next/image` | Privacy + mobile performance |
| Email | `EmailAdapter` → console/Mailpit (dev), Resend (prod) | Only for verify/reset |
| Rate limiting | `RateLimiter` interface → Postgres fixed-window table (V1) | No extra infra; Redis/Upstash adapter later |
| Search | Postgres full-text (`tsvector`, weighted) + `pg_trgm` for fuzzy title/author | Good enough for V1; isolated in `services/search` |
| Scheduled jobs | Route handlers under `/api/cron/*` protected by `CRON_SECRET`, triggered by platform cron (e.g. Vercel Cron) | Expire requests, auto-complete (if chosen) |
| Logging / errors | `pino` structured logs; Sentry optional via env | |
| Tests | Vitest (unit + integration against real Postgres in Docker), Playwright (e2e) | Financial logic tested against a real DB, not mocks |
| Package manager | pnpm | |

**Pinned in Phase 1:** Node 22 LTS (`.node-version`; Prisma 7 needs ≥ 20.19) · Next.js 16.4 with **Cache Components + Partial Prefetching** (anything reading cookies/DB per request must sit under `<Suspense>` or use `"use cache"`; never call `new Date()`/`Math.random()` during render) · `typedRoutes` on, so links to routes that don't exist yet fail typecheck · Tailwind v4 via `@tailwindcss/turbopack`, with the default palette removed so only brand tokens exist · Prisma 7 (`prisma-client` generator → `src/generated/prisma`, `@prisma/adapter-pg`, config in `prisma.config.ts`; run `prisma generate` after migrations, which also runs on `postinstall`) · Radix via the `radix-ui` umbrella package · `sonner` for toasts.

**Pinned in Phase 2:** Better Auth 1.7 (email + password, required email verification, DB sessions 30 days, cookie prefix `shelfy`). The UI calls it through server actions (`server/actions/auth.ts`); `/api/auth/*` serves the email links. Profiles are created in Better Auth's `user.create.after` hook; a `session.create.before` hook blocks suspended users. Rate limiting has two layers: app limits in actions and routes (`RateLimitBucket`, one atomic upsert per check, keys are hashed so no raw emails or IPs are stored) and Better Auth's own limiter for direct `/api/auth/*` calls. Client IP comes from `x-forwarded-for`, which is only trustworthy behind a proxy that overwrites it (Vercel does); configure this for any other host. `src/proxy.ts` gives signed-out visitors a real 307 from `/onboarding` and `/settings`, but pages and actions still check the session themselves. Avatars: sharp, sniffed format, EXIF stripped, 320px WebP, served by `/media/*` with immutable caching. Local disk only until Phase 3.

**Pinned in Phase 3:** Valuation is `server/domain/valuation.ts`, integer-exact (MRP in paise, factors as integer percentages, BigInt), so client preview and server check always agree. `ValuationRule` rows are versioned (one active, enforced by a partial unique index) and each listing stores its snapshot; edits that don't touch MRP, condition or category keep the original band, other edits revalue under the active rule. `PlatformConfig` holds `listing.maxPhotos` etc., seeded from `business-defaults.ts`. Photos are staged on upload (`BookImage.listingId` null), attached in order on save, and staged leftovers older than 24h are removed by `/api/cron/cleanup-uploads`. Each photo is stored as 1600/800/360px WebP plus a 16px blur placeholder. Storage drivers: local disk or S3-compatible (`@aws-sdk/client-s3`, tested against SeaweedFS from docker compose; MinIO's images are no longer publicly pullable). Listing drafts live in the browser (`localStorage`, per account). Dynamic pages stream metadata after `<head>` for JS-capable clients (Next 16 default); link-preview bots get it in `<head>`.

**Pinned in Phase 4:** Search is one SQL builder (`services/search.ts`) behind results and rails. Full-text uses an *expression* GIN index on `shelfy_listing_tsv(title, author, description)` ('simple' config + `unaccent`, prefix matching while typing); fuzzy fallback uses `pg_trgm` word similarity, requiring the whole phrase **and** each 3+-letter word to match so one strong word can't pull in unrelated books. Expression indexes are invisible to Prisma, so `migrate diff` stays clean (a generated `tsvector` column was tried and dropped because Prisma kept trying to remove it). Pagination is an opaque offset cursor (24/page). Distance is haversine between area centroids in SQL. Matching (`services/matching.ts`) runs after listing create/edit/resume and wishlist adds: plain SQL over normalized keys; `DirectMatch` rows are stored once in canonical order and re-validated on read (both books available, both wishes still present); notifications are de-duplicated by `(userId, dedupeKey)`. The `Notification` table holds all 12 brief types; Phase 4 emits `WISHLIST_MATCH` and `DIRECT_MATCH`. "Featured" rail needs admin curation (Phase 8). The mobile bottom nav is portalled to `<body>` because the blurred sticky header would otherwise become its containing block. Book cards are `position: relative` so visually-hidden labels stay inside horizontal rails.

**Pinned in Phase 5:** Balances are maintained by the database, not app code. A `BEFORE INSERT` trigger on `WalletTransaction` locks the wallet row (`FOR UPDATE`) and computes `availableAfter`/`reservedAfter`; CHECKs reject negative results (→ `INSUFFICIENT_CREDITS`) and wrong delta shapes per type; an `AFTER INSERT` trigger writes the new balances. Entries are inserted with `ON CONFLICT ("idempotencyKey") DO NOTHING`, so a repeated key writes nothing (the AFTER trigger never fires) and the service returns the original entry, refusing a reused key for a *different* entry. Triggers also make the ledger append-only (no UPDATE/DELETE/TRUNCATE) and reject any wallet balance change not made by the ledger trigger, so credits cannot exist without a ledger row. Starter credits: Better Auth `afterEmailVerification` → `grantStarterCredits` (key `promo:signup:<userId>`, amount from `PlatformConfig wallet.starterCredits`, 0 disables); `/wallet` also calls it, and `pnpm wallet:backfill-starter` handles earlier sign-ups. `pnpm wallet:reconcile` proves balances = Σ ledger. Scripts run with `tsx --conditions react-server` so `server-only` modules load.

**Pinned in Phase 6:** `domain/exchange-machine.ts` is the single transition table (tested exhaustively: 2 types × 10 states × 11 events × 4 roles). `services/exchanges.ts` applies side effects in one transaction per action: credits via idempotent ledger keys `exchange:<id>:reserve|release|spend|earn`, books via conditional `AVAILABLE→RESERVED→EXCHANGED` updates, status via `WHERE status = from AND version = v`. **Lock order is always books first (sorted by id), then the exchange**; a deadlock found in testing (two simultaneous accepts) led to this rule, plus a whole-transaction retry on Prisma `P2034`. A partial unique index allows one open exchange per (initiator, listing); a CHECK ties `RESERVED/EXCHANGED` to `activeExchangeId` (a swap holds two books, so it isn't unique). Pausing/removing a book declines its open requests and returns credits. Disputes freeze an exchange; admin resolution lands in Phase 8 (the machine already defines it). Meetup planning (`READY`) and chat are Phase 7; readers can confirm straight from `ACCEPTED`. On databases with pre-Phase-6 test data, the ledger→exchange FK and the reservation CHECK are `NOT VALID` (enforced for new rows); a clean database validates them.

**Pinned in Phase 7:** One conversation per exchange (`Message`, plain text, append-only by trigger; `kind = SYSTEM` lines narrate state changes). Chat opens at acceptance and is writable in ACCEPTED/READY/AWAITING_CONFIRMATION/DISPUTED, read-only afterwards; sends re-check status under a row lock. Clients poll every 4 s while visible; header badges (messages + notifications) poll every 30 s. Read state is `ExchangeParticipant.lastReadMessageAt`; NEW_MESSAGE notifications are one per unread stretch per conversation and are marked read when the chat is opened. `MeetupPlan` (public place + optional time read as India time, or a shipping note): proposing/changing it clears agreement and, from READY, moves back to ACCEPTED (`revisePlan`); only the other reader can agree (→ READY). Notifications page is keyset-paginated. 11 of the 12 brief types are emitted; `NEW_REVIEW` arrives with reviews in Phase 8.

**Pinned in Phase 8:** `requireAdmin` (services/admin/core.ts) reads the role from the database on every admin service call; admin pages also 404 for non-admins (signed-out visitors get a real 404 from the proxy; signed-in non-admins get the streamed not-found page). Every admin mutation writes an `AdminAuditLog` row in the same transaction (reason required; table append-only by trigger); wallet adjustments link ledger→audit via `auditLogId` and use key `admin:<auditId>`. `pnpm admin:grant` is the only way to grant the role. Reviews: one per participant per COMPLETED exchange (DB unique), editable 48 h (conditional update on the old rating so counters can't double-count), hidden reviews stop counting exactly once. Reports: target must match type (CHECK), one open report per reporter+target (partial unique index), disputes auto-file a DISPUTE report. Dispute resolution reuses the exchange machine (`resolveComplete`/`resolveCancel`, admin role) and ledger keys, so credits move exactly once even if two admins click together. Featured books (`featuredAt`) drive the Discover "Picked by Shelfy" rail.

**Pinned in Phase 9:** CSP without nonces (keeps prerendering; Next's guide) plus standard security headers in `next.config.ts`; Zod runs `jitless` so nothing needs `eval`. Structured logs via pino (`server/infra/logger.ts`, redaction) and `onRequestError` in `src/instrumentation.ts`; Sentry is a documented drop-in (docs/DEPLOYMENT.md). Strict `idSchema` for every id input. Search and Popular rail rewritten after `EXPLAIN` at 100k listings (docs/PERFORMANCE.md). `prisma/seed-demo.mts` builds demo data through the real services and refuses production. Quality gates: `tests/e2e/quality.spec.ts` (axe WCAG 2.1 AA + overflow at 5 widths + console/CSP errors, 23 pages), `tests/e2e/security.spec.ts`, `tests/unit/input-fuzz.test.ts`, and `tests/e2e/success-criteria.spec.ts` (all 17 brief criteria).

**Build note:** `/signup` prerenders the city list from the database (`"use cache"`, 1-hour life), so `pnpm build` needs `DATABASE_URL` to reach a migrated, seeded database. `SHOW_DEMO_CONTENT` is read at build time; changing it without a rebuild causes a hydration mismatch on `/`.

**Deployment (recommended):** Vercel (app + cron) + Neon or Supabase Postgres + Cloudflare R2 + Resend. Everything is behind env vars, so any Node host works.

## 3. Folder structure

```
shelfy/
├─ docs/                       product + engineering docs
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/              includes raw SQL (CHECKs, partial indexes, FTS)
│  └─ seed/                    dev-only seed (refuses NODE_ENV=production)
├─ public/
├─ scripts/                    grant-admin.ts, reconcile-wallets.ts
├─ src/
│  ├─ app/
│  │  ├─ (marketing)/          /, about, how-it-works, guidelines, terms, privacy, contact
│  │  ├─ (auth)/               login, signup, forgot-password, reset-password, verify-email
│  │  ├─ (app)/                authenticated shell w/ bottom nav on mobile
│  │  │  ├─ onboarding/
│  │  │  ├─ discover/          (public read; auth to act)
│  │  │  ├─ books/[id]/        details (public read)
│  │  │  ├─ books/new/  books/[id]/edit/
│  │  │  ├─ wishlist/  matches/  wallet/
│  │  │  ├─ exchanges/  exchanges/[id]/
│  │  │  ├─ messages/  notifications/  settings/
│  │  │  └─ u/[handle]/        public profile
│  │  ├─ admin/                server-guarded layout
│  │  └─ api/  auth/[...all]  uploads  cron/*  health
│  ├─ components/
│  │  ├─ ui/                   restyled primitives (button, input, dialog, sheet, toast…)
│  │  ├─ book/                 BookCard, BookCover, TypographicCover, ConditionScale, CreditChip
│  │  ├─ exchange/  wallet/  layout/  motion/  empty-states/
│  ├─ config/
│  │  ├─ business-defaults.ts  THE ONLY place default business numbers live (seed source)
│  │  └─ env.ts                zod-validated env
│  ├─ lib/                     cn(), formatters (credits, distance, dates), zod schemas
│  └─ server/
│     ├─ actions/              per-domain server actions
│     ├─ services/             per-domain services
│     ├─ domain/               pure logic
│     ├─ auth/                 better-auth config, getActor(), requireUser(), requireAdmin()
│     └─ infra/                db.ts, storage/, email/, rate-limit/, logger.ts
└─ tests/
   ├─ unit/  integration/  e2e/
   └─ helpers/                 test DB reset, factories
```

## 4. Money-grade correctness (wallet & exchanges)

1. **Integers only.** Credits are `Int`; ₹ amounts are `Int` paise.
2. **Ledger is the truth.** `Wallet.available` and `Wallet.reserved` are cached balances, updated only *inside the same transaction* that inserts the `WalletTransaction` row(s). `WalletTransaction` is append-only: there is no update or delete path in code, and a DB trigger rejects UPDATE/DELETE.
3. **DB-enforced invariants:** `CHECK (available >= 0 AND reserved >= 0)`. The DB is the last line of defence against negative balances.
4. **Conditional updates instead of read-modify-write:**
   ```sql
   UPDATE "Wallet" SET available = available - $v, reserved = reserved + $v
   WHERE "userId" = $u AND available >= $v   -- 0 rows → INSUFFICIENT_CREDITS
   UPDATE "Exchange" SET status = 'ACCEPTED', version = version + 1
   WHERE id = $e AND status = 'REQUESTED'    -- 0 rows → INVALID_STATE (lost race)
   UPDATE "BookListing" SET status = 'RESERVED', "activeExchangeId" = $e
   WHERE id = $l AND status = 'AVAILABLE'    -- 0 rows → LISTING_UNAVAILABLE
   ```
5. **Idempotency.** Every ledger row has a unique `idempotencyKey` (`exchange:{id}:reserve|release|spend|earn`, `admin:{auditId}`, `promo:signup:{userId}`). A retried or duplicated operation hits the unique constraint and becomes a no-op. A cancelled exchange can't release twice, and a completed one can't pay twice.
6. **Single transition function.** `domain/exchange-machine.ts` defines `(type, state, event, actorRole) → nextState | error`. The service calls it, then applies the side effects listed in PRODUCT_SPEC §7 in one `prisma.$transaction` (ReadCommitted plus the conditional updates above, which is enough without SERIALIZABLE).
7. **Reconciliation.** `scripts/reconcile-wallets.ts` and an integration test assert that `available + reserved == Σ ledger deltas` for every wallet.

## 5. Security

- Passwords are hashed by Better Auth (scrypt/argon2). Sessions use httpOnly, Secure, SameSite=Lax cookies. Server actions get built-in CSRF origin checks.
- `User.role` defaults to `USER`. No input schema contains `role`. `scripts/grant-admin.ts` is the only way to create an admin. `requireAdmin()` runs inside every admin service function.
- Ownership checks live in services (e.g. `listing.ownerId === actor.userId`).
- Clients never send credit amounts for exchanges. The server reads them from the listing snapshot. A listing's chosen value is validated against the band the server recomputes.
- Rate limits apply to signup, login, password reset, exchange requests, messages, reports, and uploads.
- UGC is plain text only. There's no HTML rendering anywhere, and length limits plus control-character stripping are enforced in zod.
- Uploads: MIME sniffed from bytes, ≤ 8 MB each, ≤ 8 photos per listing, re-encoded (which strips EXIF/GPS).
- Public profile DTOs are built through explicit `select`, never by returning a whole `User`. Email and other private fields are never serialized to other users.
- Secrets come only from env, validated at boot by `config/env.ts`.

## 6. Performance

- RSC + streaming for Discover/Book pages with skeletons via `loading.tsx`. Client components only for interactive islands.
- Cursor pagination everywhere (`createdAt,id`), 24 items per page on Discover.
- Prisma `include`/`select` shaped per view to avoid N+1. Card queries are a single query with joined cover, owner summary, and area.
- Images: `next/image`, responsive sizes, lazy below the fold, blur placeholder generated at upload.
- Indexes: see DATABASE_SCHEMA.md.

## 7. Trade-offs to note

- **Server actions + RSC instead of a full public REST API.** Less code and type-safe end to end. API_SPEC.md documents each operation as a contract, so a REST/mobile API can wrap the same services later.
- **Polling instead of websockets** for chat and notifications: simple and serverless-friendly. It can be swapped for a realtime provider behind `services/messaging` later.
- **No PostGIS.** Area-centroid distance with haversine plus a bounding-box prefilter is enough at city scale.
