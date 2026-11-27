# Shelfy — Product Specification (V1)

> "A book shouldn't end on your shelf. It should find its next reader."

Status: **Approved 2026-11-26.** Former [OPEN] items are resolved in §8.

---

## 1. What Shelfy is

Shelfy is a community book-circulation platform. Readers list physical books they've finished and earn **credits** when another reader gets that book. They spend credits to get books from other readers. Two readers who each want the other's book can also swap directly, with no credits involved.

It is **not** a used-book marketplace. Here is how it differs:

| Marketplace instinct | Shelfy decision |
|---|---|
| Seller sets any price | Platform suggests a value; owner adjusts within a narrow band |
| Cash changes hands | Credits only; no cash in or out in V1 |
| Buyer/seller | Readers: every user both gives and receives |
| Listing = inventory | Listing = a book looking for its next reader |
| Transactional UI | Editorial, warm, community-first UI |

**Core loop:** LIST → EARN → DISCOVER → REQUEST → EXCHANGE → REPEAT. Every screen should move the user to the next step of this loop.

## 2. Audience

Gen Z and young millennials in Indian cities: college students, young professionals, fiction and self-help readers, and exam-prep students. They mostly use mobile and are price-sensitive. They care about aesthetics and respond to community and sustainability messaging.

## 3. V1 scope

**In:** landing, auth (signup/login/logout/forgot/reset/email verification), onboarding, profiles, listing CRUD with photos, rules-based valuation, discover/search/filters, book details, wishlist ("I Want This Book", including books nobody has listed), wallet + immutable ledger, credit exchange, direct exchange + mutual matching, exchange management with two-party confirmation, disputes, exchange-scoped messaging, meetup coordination, ratings/reviews, in-app notifications, reports, admin dashboard with audit log, responsive mobile-first UI.

**Out (V1):** cash purchase or sale of books, payment gateway, shipping/courier integrations, ISBN/barcode scanning, AI valuation, KYC, subscriptions, social feed, follows, reading trackers, digital books, auctions.

The "Buy credits" screen is shown as **Coming soon**. No code path grants purchased credits.

## 4. Business rules

All numeric rules live in **one place**: the `PlatformConfig` / `ValuationRule` / `CreditPackage` tables. Defaults are seeded from `src/config/business-defaults.ts`. No business number is hardcoded anywhere else.

### 4.1 Credits
- Integer units only. No decimals anywhere: DB, API, or UI.
- Non-withdrawable, non-transferable between users, never convertible to cash.
- Credits come into existence through: credit purchases (future), admin adjustments, and **starter credits [OPEN — see §8.1]**. Exchanges move existing credits; they never create them.
- Packages (config): ₹100→90, ₹200→180, ₹500→450, ₹1,000→900. Prices are stored in paise as integers.

### 4.2 Valuation
```
raw        = MRP(₹) × conditionFactor × categoryFactor × baseFactor
suggested  = max(minValue, roundToNearest(raw, 10))
allowed    = [roundDown10(suggested × (1 − adjustPct)), roundUp10(suggested × (1 + adjustPct))]
```
Defaults: baseFactor 1.0; condition factors Like New 0.60, Very Good 0.50, Good 0.40, Acceptable 0.30, Poor 0.15; all category factors 1.0; adjustPct 10%; minValue 20 credits; MRP allowed range ₹50–₹10,000.

Worked example: ₹599, Very Good → 599 × 0.50 = 299.5 → **300** suggested, allowed **270–330**. This matches the brief.

- The server always recomputes valuation. The client only submits a *chosen* value, and the server rejects it if it falls outside the allowed band.
- Each listing stores a valuation snapshot (rule version, inputs, suggested, min, max, chosen).
- Copy: "Suggested value based on the book's original price and condition." Never "market price".
- Edition is captured for display only. It does not affect value in V1.

### 4.3 Condition scale
| Level | Description shown to users |
|---|---|
| Like New | Read once or never. No marks, creases, or spine wear. |
| Very Good | Lightly read. Minor shelf wear; no writing or loose pages. |
| Good | Clearly read. Some spine creasing or cover wear; text fully intact. |
| Acceptable | Well-loved. Noticeable wear, possible highlighting or notes; complete and readable. |
| Poor | Heavy wear, stains, or damage, but all pages present and readable. |

### 4.4 Location & privacy
- Users choose **city + area** from a curated list. Each area has a public *centroid* coordinate. No GPS is required, and no exact coordinates are ever stored for users.
- Distance = haversine between area centroids, shown rounded ("< 2 km", "~5 km", "~12 km", "In Pune").
- Exact addresses are never collected. Meetup points are free-text public places, visible only to the two participants.
- EXIF metadata (including GPS) is stripped from every uploaded photo.
- Long-distance reminder (shown in the exchange and in chat): *"Shelfy connects readers. Shipping arrangements and associated costs are agreed directly between users."*

### 4.5 Exchanges
Two separate transaction types: `CREDIT` and `DIRECT`. Full state machines are in [§7](#7-exchange-lifecycles).
- The credit value is **snapshotted** on the exchange at request time. Later edits to the listing don't affect it.
- A listing can be in at most **one** active (accepted or later) exchange. Several *pending* requests can exist at once. When one is accepted, the rest are auto-declined ("This book found another reader") and their credits are released.
- Completion requires **both** participants to confirm.
- A user cannot request their own listing, cannot request while suspended, and cannot request without enough available credits.

### 4.6 Reviews
- Only participants in a `COMPLETED` exchange can review, and each reviews the *other* participant.
- One review per (exchange, reviewer). Enforced by a DB unique constraint.
- 1–5 stars plus an optional text of up to 1,000 characters. Reviews are editable for 48h, then locked. Admins can hide reviews.

### 4.7 Moderation
- **Post-moderation:** listings go live immediately. Admins can hide, reject, or remove them, and users can report them. (A pre-approval queue can be turned on via config later.)
- Admin role is never assignable through any public API. It is granted by a server-side CLI script only.

## 5. Primary user journeys (= V1 success criteria)
1. Register → verify email → onboarding (genres, city/area) → Discover.
2. Search "Deep Work" → open details → "I Want This Book" / wishlist.
3. List a book → see suggested value → adjust within band → publish.
4. Receive request → accept → chat → agree meetup → both confirm → credits move.
5. Spend earned credits on another request.
6. See "Looks like you've found a match!" → propose direct swap → complete without credits.
7. Rate and review the other reader.

## 6. Key screens
Landing · Login/Signup/Forgot/Reset/Verify · Onboarding (4 steps) · Discover · Search results · Book details · Add/Edit listing (6 steps) · Profile (public) · Settings (private) · Wishlist · Matches · Wallet · Exchanges list · Exchange detail (status timeline + chat + meetup card) · Messages · Notifications · Admin (overview, users, listings, exchanges, disputes/reports, ledger, config, categories, audit log) · Static pages (About, How it works, Guidelines, Terms, Privacy, Contact).

## 7. Exchange lifecycles

### 7.1 Credit exchange

| State | UI label | Meaning |
|---|---|---|
| `REQUESTED` | Requested | Requester's credits are **held** |
| `ACCEPTED` | Coordinating | Owner accepted; listing reserved; chat open |
| `READY` | Ready to exchange | Meetup/shipping plan agreed by both |
| `AWAITING_CONFIRMATION` | Confirm handover | One party has confirmed |
| `COMPLETED` | Completed | Credits transferred; terminal |
| `DECLINED` | Declined | Owner declined or book went elsewhere; terminal |
| `CANCELLED` | Cancelled | Withdrawn or cancelled; terminal |
| `EXPIRED` | Expired | No response within 7 days (config); terminal |
| `DISPUTED` | Under review | Frozen until an admin resolves it |

The brief's "Accepted" and "Coordination" are merged into `ACCEPTED`. Accepting opens chat immediately, so nothing meaningful happens between those two states. The UI labels it "Coordinating".

| From | Event | Who | To | Side effects (all in one DB transaction) |
|---|---|---|---|---|
| — | request | requester | REQUESTED | `RESERVE` v credits *(timing [OPEN] §8.2)*; notify owner |
| REQUESTED | accept | owner | ACCEPTED | listing AVAILABLE→RESERVED; auto-decline other open requests on that listing (+`RELEASE` each); create conversation; notify |
| REQUESTED | decline | owner | DECLINED | `RELEASE`; notify |
| REQUESTED | withdraw | requester | CANCELLED | `RELEASE` |
| REQUESTED | timeout | system | EXPIRED | `RELEASE`; notify both |
| ACCEPTED | propose plan / agree plan | either / the other | READY | upsert MeetupDetails |
| ACCEPTED, READY | cancel (reason required) | either | CANCELLED | `RELEASE`; listing → AVAILABLE; notify |
| ACCEPTED, READY | confirm handover | either | AWAITING_CONFIRMATION | record participant confirmation |
| AWAITING_CONFIRMATION | confirm | the other party | COMPLETED | `SPEND` (requester reserved −v), `EARN` (owner available +v); listing → EXCHANGED; prompt reviews |
| ACCEPTED, READY, AWAITING_CONFIRMATION | open dispute | either | DISPUTED | create Report(type=DISPUTE); notify admins |
| AWAITING_CONFIRMATION | no response after N days | system | *[OPEN] §8.3* | |
| DISPUTED | resolve → complete | admin | COMPLETED | SPEND + EARN; audit log |
| DISPUTED | resolve → cancel | admin | CANCELLED | `RELEASE` (shown to user as "Refunded"); listing → AVAILABLE or HIDDEN; audit log |

Once a party has confirmed handover, they can no longer cancel. They can only wait or dispute.

### 7.2 Direct exchange

| From | Event | Who | To | Side effects |
|---|---|---|---|---|
| — | propose (offer my listing X for your listing Y) | A | PROPOSED | requires a mutual match: X on B's wishlist, Y on A's; both AVAILABLE |
| PROPOSED | accept | B | ACCEPTED | **both** listings AVAILABLE→RESERVED atomically (fails if either isn't available); auto-decline other open requests on both; conversation |
| PROPOSED | decline / withdraw / timeout | B / A / system | DECLINED / CANCELLED / EXPIRED | none |
| ACCEPTED → READY → AWAITING_CONFIRMATION → COMPLETED | as in credit flow | | | on COMPLETED both listings → EXCHANGED; **no ledger entries** |
| ACCEPTED, READY | cancel | either | CANCELLED | both listings → AVAILABLE |
| any active | dispute | either | DISPUTED | admin resolves to COMPLETED or CANCELLED |

If the two books have different values, the proposal and accept screens show the difference ("Your book: 300 · Their book: 250 · Difference: 50 credits"). No credits are deducted or settled in V1.

### 7.3 Listing states
`AVAILABLE` ⇄ `RESERVED` → `EXCHANGED` (terminal). The owner can move a listing to `REMOVED` (soft delete, only when not reserved) or to `PAUSED`. Admins can set `HIDDEN` or `REJECTED`. Price, condition, and photos can't be edited while the listing is `RESERVED`.

## 8. Product decisions

**Resolved 2026-11-26 — all four recommendations approved:**
- 8.1 → **Starter credits**: one-time `PROMO_GRANT` of 150 credits (config `wallet.starterCredits`) after email verification.
- 8.2 → **Reserve on request.**
- 8.3 → **Auto-complete** 7 days (config `exchange.autoCompleteDays`) after the first confirmation unless disputed.
- 8.4 → **India only**, curated cities/areas, no maps API.

The original options are kept below for context.

### 8.1 Bootstrapping the credit economy — **blocking for Phase 5/6**
With payments postponed, no user has any credits. Exchanges only *move* credits, so with no initial supply no credit exchange can ever happen. Options:
- **A (recommended):** Starter credits. Give a configurable grant (default **150**, roughly one paperback) once per user after email verification, recorded as ledger type `PROMO_GRANT`. Can be disabled or tuned in admin.
- **B:** First-listing bonus: credits when a user's first listing is published. This gives an incentive to list, but it's easier to farm with fake listings.
- **C:** No minting. Only direct swaps work until payments launch. This is the purest model, but the main credit loop stays dead.

### 8.2 When credits are reserved
The brief says "reserved on request" in §4.3 and "reserved on accept" in §8.
- **Reserve on request (recommended):** owners only ever see requests that can be paid for, and acceptance can't fail. The requester sees the credits as "held".
- Reserve on accept: credits stay free while a request is pending, but acceptance can fail if the requester spent the credits elsewhere in the meantime.

### 8.3 One party never confirms
- **Strict (as written in the brief):** no auto-completion. After 3 days, the confirming party can open a dispute for admin review.
- **Auto-complete (recommended):** after one party confirms, the other has 7 days to confirm or dispute. If they do neither, a scheduled job completes the exchange. This protects givers from requesters who go silent, and admins only see real conflicts.

### 8.4 Launch geography
Recommended: India only. Curated cities and areas (start with ~15 metros/college cities, with admin-editable areas), no maps API in V1.

## 9. Decisions made (non-blocking, revisit anytime)
- Email verification is required before listing or requesting (protects starter credits and reduces spam).
- Messaging is exchange-scoped only. Chat opens on acceptance, and there are no cold DMs.
- Chat uses polling (~5s while open), not websockets, in V1.
- Notifications are in-app only. Email is used only for auth (verify, reset).
- The UI is light theme only in V1. Tokens are structured so dark mode can be added later.
- There is a single wishlist per user, so the brief's `Wishlist` + `WishlistItem` collapse into `WishlistItem`.
- Expired/declined/cancelled exchanges don't affect ratings. A cancellation count is recorded for a future reliability signal.

## 10. Risks
| Risk | Mitigation (V1) |
|---|---|
| Inflated MRP to farm credits | MRP cap, admin moderation, listing reports, valuation snapshot audit; ISBN price lookup later |
| Sybil accounts farming starter credits via fake exchanges | Email verification, one grant per verified email, admin ledger view, admin flag on repeated pair exchanges |
| Credit race conditions (double spend/accept) | Conditional updates + DB CHECK constraints + unique idempotency keys; concurrency integration tests |
| Unsafe meetups | Public-place guidance, no addresses, report/dispute, safety copy |
| Photo metadata leaking location | EXIF stripped and re-encoded server-side |
| Empty marketplace at launch | Direct swaps + wishlist ("I Want This Book") create demand before supply; city-by-city launch |
