# Shelfy — Development Roadmap

Each phase ends with a **demo + approval gate**. A phase is done only when its exit criteria are verified against a real database. Mocked UI doesn't count.

| Phase | Theme | Depends on open decision |
|---|---|---|
| 0 | Planning & design direction ✅ (this) | — |
| 1 | Foundation & design system ✅ (2026-11-26) | — |
| 2 | Auth, onboarding, profiles ✅ (2026-11-26) | — |
| 3 | Listings & valuation ✅ (2026-11-27) | — |
| 4 | Discovery, search, wishlist, wishlist matching ✅ (2026-11-27) | — |
| 5 | Wallet & ledger ✅ (2026-11-27) | **§8.1 starter credits**, §8.2 reservation timing |
| 6 | Exchanges (credit + direct), disputes ✅ (2026-11-27) | §8.2, **§8.3 unconfirmed handling** |
| 7 | Messaging, meetup coordination, notifications ✅ (2026-11-27) | — |
| 8 | Reviews, reports, admin ✅ (2026-11-27) | — |
| 9 | Hardening & launch readiness ✅ (2026-11-27) | — |

(§ references point to PRODUCT_SPEC.md §8.)

---

### Phase 1 — Foundation & design system
**Build:** Next.js + TS strict + Tailwind v4 tokens + fonts; ESLint/Prettier; pnpm; Docker Compose (Postgres 16, Mailpit); Prisma init with User/Profile/City/Area/Category; `config/env.ts`, `config/business-defaults.ts`; restyled UI primitives (Button, Input, Chip, Dialog/Sheet, Toast, Skeleton, Tabs); BookCover (photo + typographic), BookCard, CreditChip, ConditionScale, StatusPill, EmptyState; top nav, mobile bottom nav, footer; landing page (hero, how it works, featured, community, final CTA); static pages; auth screens UI; motion primitives with reduced-motion.
**Exit:** Lighthouse mobile ≥ 90 performance and 100 accessibility on landing; no horizontal overflow at 360px; component gallery route (`/dev/ui`, dev-only).

### Phase 2 — Auth, onboarding, profiles
**Build:** Better Auth (signup, login, logout, verify email, forgot/reset, session list); rate limiting; onboarding (welcome → genres → city/area → discover; skippable); public profile `/u/[handle]`; settings (edit name, bio, area, genres, avatar upload via storage adapter + sharp).
**Tests:** auth flows (integration), profile DTO never leaks email, e2e signup → onboarding.
**Exit:** real account can register, verify via Mailpit, reset password, edit profile.

### Phase 3 — Listings & valuation
**Build:** `domain/valuation.ts` + ValuationRule; `domain/normalize.ts` + canonical Book upsert; 6-step listing flow with draft persistence in local state; image upload pipeline (staging, EXIF strip, WebP sizes, blur); book details page; edit/pause/remove; listing state guards.
**Tests:** valuation table tests (₹599/Very Good → 300 / 270–330, rounding, min value, MRP bounds); server rejects out-of-band value; ownership checks; normalization cases.
**Exit:** list a book with photos end to end, see it on its details page, edit and remove it.

### Phase 4 — Discovery & wishlist
**Build:** FTS + trigram migration; `searchListings` with all filters/sorts + cursor pagination; Discover rails (featured, recent, popular, nearby, recommended); debounced search with typeahead; filter sheet on mobile; wishlist (from listing or free-text "I Want This Book"); wishlist-match notifications (deduped); direct-match detection + Matches page (UI only for proposing until Phase 6).
**Tests:** search relevance smoke tests, filter combinations, distance sorting, match detection (incl. author variants, dismissals, inactive listings excluded, no duplicate notifications).
**Exit:** find "Deep Work" by partial title/author; wishlist a missing book, list it from another account, see the notification.

### Phase 5 — Wallet & ledger
**Build:** Wallet + WalletTransaction with SQL CHECKs and append-only trigger; `services/wallet` primitives (`reserve`, `release`, `settle`, `grant`, `adminAdjust`) all idempotent; starter grant (if approved); wallet page (balances, history, coming-soon packages); reconciliation script.
**Tests:** unit credit math; integration: concurrent reserves can't overdraw, duplicate idempotency keys are no-ops, reconciliation holds after randomized operation sequences.
**Exit:** wallet shows correct balances after scripted operations; no path can create credits without a ledger row.

### Phase 6 — Exchanges
**Build:** `domain/exchange-machine.ts`; credit request/accept/decline/withdraw/cancel/confirm/dispute; direct propose/accept/cancel/confirm; listing reservation + auto-decline of competing requests; exchanges list + detail with timeline and next-action CTA; expiry cron (+ auto-complete if chosen).
**Tests:** full transition table (every allowed + every forbidden transition); authorization per actor role; race tests (two owners-accepts, accept vs withdraw, double confirm, cancel vs confirm); credit conservation across lifecycles; e2e credit exchange and direct exchange.
**Exit:** success criteria 9–16 pass on real DB.

### Phase 7 — Messaging & notifications
**Build:** conversation per exchange, polling chat, unread indicators, system messages for state changes, meetup plan card (propose/agree), long-distance shipping reminder; notification centre, unread badge, mark read/all; all 12 notification types wired.
**Tests:** only participants can read/send; chat read-only after terminal states; notification dedupe.

### Phase 8 — Reviews, reports, admin
**Build:** review prompt after completion, review form, profile rating aggregates; report flows; admin area (users, listings moderation, exchanges, dispute resolution, reports, ledger view, wallet adjustment, config, valuation rules, credit packages, categories, audit log); `grant-admin` script.
**Tests:** review eligibility/duplicates; admin endpoints reject non-admins; every admin mutation writes an audit entry; dispute resolution moves credits exactly once.

### Phase 9 — Hardening
Security review (authz matrix, input fuzzing, rate limits, headers/CSP), DB review (indexes via `EXPLAIN` on hot queries), performance passes (bundle, images, RSC boundaries), accessibility audit, responsive QA at 360/390/768/1024/1440, error/empty state sweep, Sentry + logging, production env checklist, migration dry run, seed guard verified, README deploy guide.
**Exit:** all 17 success criteria pass in an e2e suite against a production-like build.

## Testing strategy summary
- **Unit (Vitest):** `server/domain/*`: valuation, normalization, state machine, distance, credit formatting.
- **Integration (Vitest + Docker Postgres):** services with a real DB, including concurrency tests using `Promise.all` on parallel transactions.
- **E2E (Playwright):** registration → onboarding; list → request → accept → confirm × 2 → credits; direct swap; review.
- CI runs lint, typecheck, unit, integration, then e2e on PRs.

## Future (post-V1, architecture-ready)
Payment gateway for credit packages (ledger `PURCHASE` + `externalRef`), ISBN lookup / MRP verification, realtime chat, email/push notifications, dark mode, "this copy's journey" (lineage of a physical copy across readers), city expansion with a maps provider.
