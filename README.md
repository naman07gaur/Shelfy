# Shelfy

> A book shouldn't end on your shelf. It should find its next reader.

Shelfy is a community book-circulation platform. Readers list books they've finished, earn credits when another reader gets them, and spend those credits on their next read. They can also swap books directly with someone who wants theirs.

**Status:** V1 complete (Phases 0–9). All 17 success criteria from the brief pass end-to-end against a production build. Deploying: on AWS (EC2 + RDS + S3 + SES, Docker) see [DEPLOY_AWS](docs/DEPLOY_AWS.md); general checklist in [DEPLOYMENT](docs/DEPLOYMENT.md).

## Getting started

Requirements: **Node 22** (pinned in `.node-version`), **pnpm 10**, **Docker**.

```bash
fnm use                # or nvm use / any manager that reads .node-version
cp .env.example .env
pnpm install           # also generates the Prisma client
pnpm db:up             # Postgres :5433, Mailpit http://localhost:8025, S3-compatible store :8333 (optional)
pnpm db:migrate        # apply migrations
pnpm db:seed           # categories, cities/areas, valuation rule v1, config defaults (safe in any environment)
pnpm db:seed:demo      # optional: demo readers & activity; log in as ananya@demo.shelfy.local / shelfy-demo-2026
pnpm dev               # http://localhost:3000
```

Useful routes: `/` landing · `/discover` search & browse · `/wishlist` · `/matches` · `/notifications` · `/wallet` · `/exchanges` · `/messages` · `/admin` (admins only) · `/signup` · `/login` · `/onboarding` · `/books/new` list a book · `/books/<id>` · `/u/<handle>` public profile · `/settings` · `/dev/ui` component gallery (development only; 404 in production).

**Trying sign-up locally:** emails (confirmation, password reset) land in Mailpit at http://localhost:8025. Click the link there to confirm the account.

### Scripts

| Script                                | What it does                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm check`                          | lint + typecheck + unit tests                                                                  |
| `pnpm test`                           | unit + integration tests (integration uses the `shelfy_test` database)                         |
| `pnpm test:unit` / `test:integration` | one suite only                                                                                 |
| `pnpm test:e2e`                       | Playwright against a production build on :3100 (uses installed Chrome, Mailpit, `shelfy_test`) |
| `pnpm build`                          | production build (needs the database, see below)                                               |
| `pnpm format`                         | Prettier (with Tailwind class sorting)                                                         |
| `pnpm db:migrate` / `db:deploy`       | create+apply migrations (dev) / apply only (prod)                                              |
| `pnpm db:seed` / `db:studio`          | reference data / Prisma Studio                                                                 |
| `pnpm wallet:reconcile`               | checks every wallet balance equals its ledger (exit 1 if not)                                  |
| `pnpm wallet:backfill-starter`        | grants missing starter credits to verified readers (idempotent)                                |
| `pnpm admin:grant <email> [--revoke]` | the only way to make someone an admin (audited)                                                |
| `pnpm db:seed:demo`                   | demo readers, books, exchanges, chat, reviews (refuses production)                             |

`pnpm build` prerenders the sign-up page's city list from the database, so the database must be running, migrated and seeded.

### Environment

See [.env.example](.env.example). Production refuses to start without `BETTER_AUTH_SECRET` (32+ chars) and `SMTP_HOST`. Photos are stored on local disk by default (`STORAGE_DRIVER=local`, single server only) or in any S3-compatible store (`STORAGE_DRIVER=s3`: AWS S3, Cloudflare R2, …); see `.env.example`. Scheduled jobs (hourly, `Authorization: Bearer $CRON_SECRET`; `vercel.json` sets them up on Vercel): `/api/cron/expire-exchanges` (unanswered requests expire, credits return), `/api/cron/auto-complete` (completes exchanges 7 days after the first confirmation unless disputed), `/api/cron/cleanup-uploads` (photos from listings never published). `GET /api/health` pings the database. `SHOW_DEMO_CONTENT=true` shows a clearly labelled **sample shelf** on the landing page during development. Keep it `false` in production so sample books never look like real community activity.

## Project layout

```
prisma/            schema, migrations, reference-data seed
src/app/           routes: (marketing), (auth), (app), api/auth, api/uploads, media, dev/ui
src/components/    ui/ primitives · book/ · brand/ · layout/ · illustration/ · auth/
src/config/        env.ts (validated) · business-defaults.ts (the only home of business numbers)
src/lib/           formatting, conditions, statuses, validation schemas
src/server/        infra/ (db) · services/ (business logic)
tests/             unit/ · integration/ (real Postgres) · e2e/ (Playwright)
docs/              product + engineering docs
```

## Documentation

| Doc                                                      | What it covers                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------- |
| [PRODUCT_SPEC](docs/PRODUCT_SPEC.md)                     | Scope, business rules, valuation, exchange lifecycles, decisions |
| [TECHNICAL_ARCHITECTURE](docs/TECHNICAL_ARCHITECTURE.md) | Stack, layering, folder structure, wallet correctness, security  |
| [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md)               | Entities, constraints, indexes, normalization                    |
| [API_SPEC](docs/API_SPEC.md)                             | Every operation: auth level, input, rules, errors                |
| [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md)                   | Tokens, type, components, motion, voice                          |
| [DEVELOPMENT_ROADMAP](docs/DEVELOPMENT_ROADMAP.md)       | Phases 1–9 with exit criteria and tests                          |
| [DEPLOYMENT](docs/DEPLOYMENT.md)                         | Production checklist, crons, monitoring, security posture        |
| [DEPLOY_AWS](docs/DEPLOY_AWS.md)                         | Step-by-step AWS deployment with Docker (EC2 + RDS + S3 + SES)   |
| [PERFORMANCE](docs/PERFORMANCE.md)                       | Query plans, Lighthouse, quality sweep results                   |
| [Design preview](design/preview.html)                    | Phase 0 static design sample                                     |
