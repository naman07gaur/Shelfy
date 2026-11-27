# Shelfy — API Specification

Shelfy exposes its operations as **server actions** (mutations from the UI) and **RSC read functions**, plus a few **route handlers**. Each operation below is a contract: auth requirement, input (zod), output, and errors. All of them delegate to `server/services/*`, so a REST surface can wrap the same contracts later.

## Conventions

**Result envelope** (server actions):
```ts
type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> } };
```
Route handlers return the same shape with HTTP status codes (400 validation, 401, 403, 404, 409 conflict/state, 429, 500).

**Error codes:** `VALIDATION`, `UNAUTHENTICATED`, `EMAIL_UNVERIFIED`, `FORBIDDEN`, `SUSPENDED`, `NOT_FOUND`, `RATE_LIMITED`, `INSUFFICIENT_CREDITS`, `LISTING_UNAVAILABLE`, `INVALID_STATE`, `DUPLICATE`, `OUT_OF_RANGE`, `INTERNAL`.

**Auth levels:** `public` · `user` (signed in) · `verified` (signed in + email verified + not suspended) · `participant` (user is in the exchange) · `owner` (owns the resource) · `admin`.

**Pagination:** `{ cursor?: string, limit?: number(≤ 48) }` → `{ items, nextCursor | null }`.

## Auth (Better Auth, `/api/auth/*`)
| Operation | Auth | Notes |
|---|---|---|
| signUp `{name, email, password(≥ 8), cityId, areaId?}` | public, rate-limited | Creates User, Profile, Wallet(0). Sends verification email |
| signIn `{email, password}` | public, rate-limited | Generic error on failure (no account enumeration) |
| signOut | user | |
| requestPasswordReset `{email}` | public, rate-limited | Always returns ok |
| resetPassword `{token, password}` | public | Revokes other sessions |
| verifyEmail `{token}` | public | Triggers starter grant if enabled (idempotent key `promo:signup:{userId}`) |

## Users & onboarding
| Operation | Auth | Input → Output |
|---|---|---|
| `completeOnboarding` | user | `{genreIds[], areaId?}` → profile |
| `updateProfile` | user | `{name?, bio?, areaId?, genreIds?, handle?}` → profile |
| `uploadAvatar` (route `POST /api/uploads/avatar`) | user | multipart → `{imageUrl}` |
| `getPublicProfile(handle)` | public | → `{name, handle, image, city, area, bio, genres, listingCount, completedExchanges, rating:{avg,count}, availableListings(page), reviews(page)}`. **Never** email/role/wallet |

## Locations & categories
| `listCities()`, `listAreas(cityId)`, `listCategories()` | public | cached |

## Listings
| Operation | Auth | Input → Output / Rules |
|---|---|---|
| `previewValuation` | user | `{mrpRupees, condition, categoryId}` → `{suggested, min, max, ruleVersion, explanation}`; pure, no writes |
| `uploadListingImage` (route `POST /api/uploads/listing-image`) | verified, rate-limited | multipart → `{uploadId, url, width, height}`; staged under user, attached on publish; orphans cleaned by cron |
| `createListing` | verified | `{title, author, categoryId, description, mrpRupees, edition?, publicationYear?, condition, imageUploadIds[1..8], areaId, allowsMeetup, allowsShipping, chosenCreditValue}` → listing. Server recomputes valuation, rejects with `OUT_OF_RANGE` if chosen value is outside band. Upserts canonical Book. Triggers wishlist + direct matching |
| `updateListing` | owner | same fields partial; `INVALID_STATE` if RESERVED/EXCHANGED; valuation recomputed if MRP/condition/category changes |
| `pauseListing` / `resumeListing` | owner | AVAILABLE ⇄ PAUSED |
| `removeListing` | owner | → REMOVED; `INVALID_STATE` if RESERVED; auto-declines open requests (releases credits) |
| `getListing(id)` | public | details + images + owner public summary + area + distance (if viewer has area) + viewer context `{inWishlist, myOpenExchange?, directMatch?}`. HIDDEN/REJECTED/REMOVED → 404 for non-owners |

## Discovery & search
| `searchListings` | public | `{q?, categoryIds?, conditions?, minCredits?, maxCredits?, cityId?, maxDistanceKm?, method?: 'MEETUP'|'SHIPPING', listedWithinDays?, sort: 'recent'|'credits_asc'|'credits_desc'|'nearest', cursor?, limit?}` → `{items: ListingCard[], nextCursor}`. Only AVAILABLE. `nearest` requires viewer area or cityId |
| `getDiscoverRails` | public | → `{featured, recent, popular (most wishlisted), nearby?, recommended?}` (each ≤ 12 cards) |
| `suggestBooks(q)` | public | typeahead over canonical Book (title/author, trigram) for search and wishlist entry; debounced 250 ms client-side |

`ListingCard = {id, title, author, coverUrl?, blurDataUrl?, creditValue, condition, city, area, distanceKm?, owner:{handle, name, image, ratingAvg?}}`

## Wishlist & matches
| `addWishlistItem` | verified | `{bookId?} | {title, author?}` → item; `DUPLICATE` handled as ok (idempotent). Triggers direct matching |
| `removeWishlistItem(id)` | owner | |
| `listWishlist` | user | → items with `{availableCount, nearestListing?}` |
| `listDirectMatches` | user | → `{matchId, myListing, theirListing, otherUser(public summary), valueDifference}` (non-dismissed, both AVAILABLE) |
| `dismissDirectMatch(id)` | participant of match | |

## Wallet
| `getWallet` | user | → `{available, reserved, totalEarned, totalSpent}` |
| `listWalletTransactions` | user | paginated, user-facing descriptions |
| `listCreditPackages` | public | → packages + `{purchasingEnabled: false}` |
| *(no purchase operation exists in V1)* | | |

## Exchanges
| Operation | Auth | Rules |
|---|---|---|
| `requestCreditExchange` | verified, rate-limited | `{listingId, method, note?}`. Not own listing; listing AVAILABLE; method allowed by listing; no existing open request by same user; reserve `creditAmount = listing.creditValue` (`INSUFFICIENT_CREDITS`) |
| `proposeDirectExchange` | verified | `{myListingId, theirListingId}`; requires valid mutual match |
| `respondToExchange` | owner / recipient | `{exchangeId, decision:'accept'|'decline'}` |
| `withdrawExchange` | initiator | REQUESTED/PROPOSED only |
| `proposeMeetupPlan` | participant | `{exchangeId, method, publicPlace?, proposedTime?, shippingNote?}`; resets agreement if changed |
| `agreeMeetupPlan` | the *other* participant | → READY |
| `confirmHandover` | participant | idempotent per participant; second confirmation completes |
| `cancelExchange` | participant | `{exchangeId, reason}`; ACCEPTED/READY only |
| `openDispute` | participant | `{exchangeId, reason, details}` |
| `listMyExchanges` | user | `{tab:'active'|'requests'|'history'}` |
| `getExchange(id)` | participant or admin | timeline, participants (public summaries), books, meetup, my next actions |

Every exchange mutation: zod parse → load with participants → `exchangeMachine.transition()` → conditional updates + ledger + notifications in one transaction. A lost race returns `INVALID_STATE` with the current status.

## Messaging
| `listConversations` | user | with last message + unread count |
| `getMessages` | participant | `{exchangeId, after?: cursor}` (polling) |
| `sendMessage` | participant, rate-limited | `{exchangeId, body(1..2000)}`; allowed in ACCEPTED, READY, AWAITING_CONFIRMATION, DISPUTED; read-only otherwise |
| `markConversationRead` | participant | |

## Notifications
| `listNotifications`, `getUnreadCount`, `markNotificationRead(id)`, `markAllRead` | user | |

## Reviews & reports
| `createReview` | participant of COMPLETED exchange | `{exchangeId, rating 1..5, body?}`; `DUPLICATE` on second |
| `updateReview` | reviewer, within 48h | |
| `createReport` | verified, rate-limited | `{type, targetId, reason, details?}` |

## Admin (`requireAdmin` in every service; all mutations write AdminAuditLog with required `reason`)
`adminListUsers`, `adminSuspendUser`, `adminUnsuspendUser`, `adminListListings`, `adminModerateListing {action: hide|unhide|reject|remove}`, `adminListExchanges`, `adminResolveDispute {exchangeId, outcome: complete|cancel, listingOutcome?}`, `adminListReports`, `adminResolveReport`, `adminListTransactions`, `adminAdjustWallet {userId, delta, reason}` (cannot drive available < 0), `adminGetConfig`, `adminUpdateConfig`, `adminCreateValuationRule` (new version, activates), `adminUpsertCreditPackage`, `adminUpsertCategory`, `adminListAuditLog`.

## Route handlers
| Route | Purpose | Auth |
|---|---|---|
| `/api/auth/[...all]` | Better Auth | — |
| `POST /api/uploads/listing-image`, `POST /api/uploads/avatar` | image intake (sharp) | verified / user |
| `POST /api/cron/expire-exchanges` | REQUESTED/PROPOSED past `expiresAt` → EXPIRED | `CRON_SECRET` |
| `POST /api/cron/auto-complete` | only if §8.3 auto-complete chosen | `CRON_SECRET` |
| `POST /api/cron/cleanup-uploads` | orphaned staged images | `CRON_SECRET` |
| `GET /api/health` | liveness + DB ping | public |
