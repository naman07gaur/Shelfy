# Shelfy — Performance notes (Phase 9)

## Query plans
Measured with `EXPLAIN ANALYZE` on a throwaway database holding 3,000 readers, 100,000 listings,
30,000 wishes and 200,000 notifications (synthetic data generated in SQL).

| Query | Before | After | Change |
|---|---|---|---|
| Search "atomik habbits" (typo) | 1,008 ms | 1.5 ms | Candidates fetched per index (FTS GIN, two trigram GINs, category) via `UNION`, then the precise rule applied. A single `OR` across them prevented any index use |
| Discover "Popular" rail | 1,258 ms | 98 ms | Wishes counted once per book (`GROUP BY`) instead of a correlated count per listing |
| Notifications page | 10 ms | 0.9 ms | New index `(userId, createdAt DESC, id DESC)` |
| Recent rail | 0.45 ms | — | `(status, publishedAt DESC, id)` index |
| Unread notification count | 0.08 ms | — | `(userId, readAt, createdAt)` index |
| Wallet history | 0.5 ms | — | `(walletUserId, createdAt DESC, id)` index |
| Open requests on a book | 0.02 ms | — | `(listingId, status)` / `(offeredListingId, status)` |

Public rails and the landing shelf are additionally cached (`"use cache"`, tag `listings`,
refreshed on every listing change).

## Lighthouse (mobile, production build)
| Page | Perf | A11y | Best practices | SEO |
|---|---|---|---|---|
| `/` | 92 | 100 | 100 | 100 |
| `/discover` | 87–93 | 100 | 100 | 100 |
| `/books/[id]` | 96 | 100 | 100 | 91* |
| `/login` | 94–98 | 100 | 100 | 100 |

\* Next.js streams metadata for dynamic pages after `<head>` for JS-capable clients; link-preview
bots receive it in `<head>`. Lighthouse counts this as a missing meta description.

## Automated quality sweep
`tests/e2e/quality.spec.ts`: 23 pages (signed out, signed in, admin) × 360/390/768/1024/1440 px →
no horizontal overflow, no console errors (including CSP violations), and **zero axe WCAG 2.1 AA
violations**.
