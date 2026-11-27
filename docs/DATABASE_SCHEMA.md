# Shelfy — Database Schema (PostgreSQL + Prisma)

This is the logical design. The actual `schema.prisma` is written in Phase 1–2 from this document, and DB features Prisma can't express are added as raw SQL migrations (marked **SQL**).

Conventions: `id` = `cuid2` string PK · `createdAt`/`updatedAt` on all mutable tables · credits are `Int` · ₹ is `Int` paise · soft-delete via status, never row delete for listings/exchanges/ledger.

## Entity map

```
User 1─1 UserProfile ─* UserGenre *─1 BookCategory
User 1─1 Wallet 1─* WalletTransaction
User 1─* BookListing *─1 Book (canonical work)    BookListing 1─* BookImage
User 1─* WishlistItem *─0..1 Book
Exchange 1─* ExchangeParticipant *─1 User           (exactly 2 participants)
ExchangeParticipant *─0..1 BookListing               (the book this participant gives)
Exchange 1─1 Conversation 1─* Message
Exchange 1─0..1 MeetupDetails
Exchange 1─* Review                                  (≤ 2)
DirectMatch (userA,listingA) ⇄ (userB,listingB)
City 1─* Area ; UserProfile/BookListing *─1 Area
Notification, Report, AdminAuditLog, PlatformConfig, ValuationRule, CreditPackage, RateLimitBucket
Better Auth tables: Session, Account, Verification
```

## Tables

### Identity
**User** — `id, email (unique, citext), emailVerified bool, name, image?, role enum(USER, ADMIN) default USER, status enum(ACTIVE, SUSPENDED) default ACTIVE, suspendedReason?, createdAt`.
**UserProfile** — `userId PK/FK, handle (unique, citext), bio? (≤ 280), areaId? FK, onboardingCompletedAt?, completedExchangeCount Int default 0, ratingSum Int default 0, ratingCount Int default 0, cancellationCount Int default 0`. Counters are updated in the same transaction as the event that changes them.
**UserGenre** — `(userId, categoryId)` PK.
**Session / Account / Verification** — managed by Better Auth.

### Location
**City** — `id, name, state, slug unique, lat, lng, isActive`.
**Area** — `id, cityId FK, name, slug, lat, lng (centroid), isActive`; unique `(cityId, slug)`; index `(lat, lng)`.

### Books
**BookCategory** — `id, slug unique, name, sortOrder, isActive, valuationFactor Decimal(4,2)? ` (null = 1.0). Admin-managed; seeded with the 17 categories from the brief.
**Book** (canonical work used for matching) — `id, title, author, titleKey, authorKey, createdAt`; unique `(titleKey, authorKey)`; index `titleKey`; **SQL** trigram GIN on `title`, `author`.
**BookListing** —
`id, ownerId FK, bookId FK, categoryId FK, areaId FK, title, author (as entered), description (≤ 2000), mrpPaise Int, edition?, publicationYear?, condition enum(LIKE_NEW, VERY_GOOD, GOOD, ACCEPTABLE, POOR), creditValue Int, valuationSnapshot Json {ruleVersion, mrpPaise, condition, categoryFactor, suggested, min, max}, allowsMeetup bool, allowsShipping bool, status enum(AVAILABLE, RESERVED, EXCHANGED, PAUSED, REMOVED, HIDDEN, REJECTED), activeExchangeId? (unique), moderationNote?, publishedAt, createdAt, updatedAt, searchVector tsvector (SQL generated)`.
- **SQL** `CHECK (allowsMeetup OR allowsShipping)`, `CHECK (creditValue > 0)`, `CHECK (mrpPaise > 0)`.
- Indexes: `(status, publishedAt DESC, id)`, `(status, categoryId, publishedAt DESC)`, `(status, creditValue)`, `(ownerId, status)`, `(areaId, status)`, `(bookId, status)`; **SQL** GIN on `searchVector`.

**BookImage** — `id, listingId FK, storageKey, width, height, blurDataUrl, position Int`; unique `(listingId, position)`. Position 0 = cover.

### Wishlist & matching
**WishlistItem** — `id, userId FK, bookId? FK, title, author?, titleKey, authorKey?, createdAt`; unique `(userId, titleKey, authorKey)`; index `(titleKey)`.
**DirectMatch** — `id, userAId, listingAId (A gives), userBId, listingBId (B gives), dismissedByA bool, dismissedByB bool, createdAt`; unique `(listingAId, listingBId)` with the canonical ordering `userAId < userBId`. Validity (both listings still AVAILABLE) is checked at query time.

### Wallet
**Wallet** — `userId PK/FK, available Int default 0, reserved Int default 0, totalEarned Int default 0, totalSpent Int default 0, updatedAt`. **SQL** `CHECK (available >= 0 AND reserved >= 0)`.
**WalletTransaction** (append-only) —
`id, walletUserId FK, type enum(RESERVE, RELEASE, SPEND, EARN, PURCHASE, REFUND, ADMIN_ADJUSTMENT, PROMO_GRANT), availableDelta Int, reservedDelta Int, availableAfter Int, reservedAfter Int, exchangeId? FK, auditLogId? FK, externalRef? (future payment id), description, idempotencyKey unique, createdAt`.
- Index `(walletUserId, createdAt DESC)`.
- **SQL** trigger: reject UPDATE/DELETE.
- Delta shapes: RESERVE (−v, +v) · RELEASE/REFUND (+v, −v) · SPEND (0, −v) · EARN (+v, 0) · PURCHASE/PROMO_GRANT (+v, 0) · ADMIN_ADJUSTMENT (±v, 0).
- User-facing history hides internal RESERVE/RELEASE pairs that net to zero, showing them as "Held"/"Released" only while relevant.

**CreditPackage** — `id, pricePaise Int, credits Int, isActive, sortOrder`.

### Exchanges
**Exchange** —
`id, publicRef (e.g. "SHX-7K2Q9", unique), type enum(CREDIT, DIRECT), status enum(REQUESTED, PROPOSED, ACCEPTED, READY, AWAITING_CONFIRMATION, COMPLETED, DECLINED, CANCELLED, EXPIRED, DISPUTED), creditAmount Int? (CREDIT only, snapshot), method enum(MEETUP, SHIPPING)?, initiatorId FK, cancelReason?, cancelledById?, expiresAt?, acceptedAt?, completedAt?, version Int default 0, createdAt, updatedAt`.
- **SQL** `CHECK ((type='CREDIT' AND creditAmount > 0) OR (type='DIRECT' AND creditAmount IS NULL))`.
- Indexes: `(status, expiresAt)` for cron, `(createdAt)`.
- **SQL** partial unique: one open request per (requester, listing) — enforced on ExchangeParticipant below.

**ExchangeParticipant** — `exchangeId FK, userId FK, role enum(REQUESTER, OWNER, PROPOSER, RECIPIENT), givesListingId? FK, confirmedAt?, lastReadMessageAt?`; PK `(exchangeId, userId)`; index `(userId)`, `(givesListingId)`.
- CREDIT: OWNER gives the listing; REQUESTER gives nothing.
- DIRECT: both give a listing.

**MeetupDetails** — `exchangeId PK/FK, method, publicPlace? (≤ 200), proposedTime?, shippingNote? (≤ 500), proposedById, agreedById?, agreedAt?, updatedAt`.

### Messaging & notifications
**Conversation** — `id, exchangeId unique FK, createdAt, lastMessageAt`.
**Message** — `id, conversationId FK, senderId FK? (null = system message, e.g. "Meetup plan agreed"), body (≤ 2000), createdAt`; index `(conversationId, createdAt)`.
Unread = messages with `createdAt > participant.lastReadMessageAt`.

**Notification** — `id, userId FK, type enum(…12 types from brief…), title, body, href, dedupeKey?, readAt?, createdAt`; unique `(userId, dedupeKey)`; index `(userId, readAt, createdAt DESC)`.

### Trust & admin
**Review** — `id, exchangeId FK, reviewerId FK, revieweeId FK, rating SmallInt, body?, isHidden bool, editableUntil, createdAt`; unique `(exchangeId, reviewerId)`; **SQL** `CHECK (rating BETWEEN 1 AND 5)`, `CHECK (reviewerId <> revieweeId)`; index `(revieweeId, createdAt DESC)`.
**Report** — `id, type enum(LISTING, USER, MESSAGE, REVIEW, DISPUTE), reporterId, targetListingId?, targetUserId?, targetMessageId?, targetReviewId?, exchangeId?, reason enum, details?, status enum(OPEN, IN_REVIEW, RESOLVED, DISMISSED), resolution?, resolvedById?, resolvedAt?, createdAt`; index `(status, createdAt)`.
**AdminAuditLog** (append-only) — `id, adminId FK, action (e.g. "wallet.adjust", "listing.hide", "user.suspend", "config.update", "dispute.resolve"), targetType, targetId, before Json?, after Json?, reason (required), createdAt`. **SQL** reject UPDATE/DELETE.

### Configuration
**PlatformConfig** — key/value with typed JSON (`exchange.requestExpiryDays`, `exchange.autoCompleteDays`, `wallet.starterCredits`, `listing.maxPhotos`, …). Each change writes an audit entry.
**ValuationRule** — `version Int PK, baseFactor, conditionFactors Json, adjustPct, roundTo, minValue, mrpMinPaise, mrpMaxPaise, isActive, createdById, createdAt`. Only one active rule at a time. Old versions are kept so listing snapshots stay explainable.
**RateLimitBucket** — `key, windowStart, count`; PK `(key, windowStart)`.

## Normalization (matching keys)
`titleKey`: NFKD → strip diacritics → lowercase → drop subtitle after `:` → drop punctuation → drop leading "the/a/an" → collapse whitespace.
`authorKey`: same pipeline, collapse initials ("J. K." → "jk"), then sort tokens ("Clear, James" = "James Clear" → "clear james").
Implemented once in `server/domain/normalize.ts` and unit-tested.

## Migrations policy
Prisma Migrate only. Raw SQL lives inside migration files, so the schema never changes by hand. Seeds are idempotent and refuse to run in production.
