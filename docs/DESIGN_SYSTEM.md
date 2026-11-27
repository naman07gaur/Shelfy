# Shelfy — Design System

Live preview: open [`design/preview.html`](../design/preview.html) in a browser.

## 1. Idea

**"The reading room, not the marketplace."** Shelfy should feel like a well-kept independent bookshop crossed with a literary magazine: warm paper, ink, hairline rules, generous margins. Books are the only loud thing on the page.

Signature elements make the brand recognizable without the logo:

1. **Serif book titles everywhere.** Any book title, on a card, in a notification, or in chat context, is set in the display serif. UI chrome is always sans. This contrast *is* the brand.
2. **"From the shelf of…" ex-libris tag.** Listings never say "Seller". Each card carries a small bookplate line: *From Aanya's shelf · Koramangala*. Readers give books away; they don't sell them.
3. **Typographic covers.** When there's no photo, books get a designed cover: a solid tone from the cover palette, the title in serif, a thin spine strip, and the author in small caps. These are never grey boxes.
4. **The bookmark credit mark.** Credits always appear as a number plus a small bookmark glyph in clay (`▮` shape with a notch). Credits are never shown with a ₹ sign.
5. **Numbered editorial sections.** Section kickers read "No. 01 — How it works" in small caps with a hairline rule.
6. **Five-segment condition scale** instead of star icons or text-only badges.

## 2. Colour

| Token | Hex | Use |
|---|---|---|
| `--paper` | `#F8F7F3` | page background |
| `--paper-2` | `#F0EEE7` | sections, inputs at rest, cover backdrops |
| `--card` | `#FFFFFF` | cards, sheets, dialogs |
| `--ink` | `#252721` | primary text |
| `--ink-2` | `#62625A` | secondary text (**adjusted** from `#77776D`, which is ~4.3:1 on paper and fails AA for body text; `#62625A` is ~5:1) |
| `--ink-3` | `#9A998F` | placeholders, disabled (non-essential text only) |
| `--line` | `#E7E4DC` | borders, hairlines |
| `--sage` | `#526B55` | primary actions, links, active states (5.4:1 on paper) |
| `--sage-deep` | `#435845` | hover/pressed |
| `--sage-tint` | `#E5EBE3` | selected chips, success backgrounds |
| `--clay` | `#DDA77B` | accent **fills only** (credit mark, highlights, illustration); never text on light bg |
| `--clay-deep` | `#A8693F` | clay used as text (AA on paper) |
| `--clay-tint` | `#F6E8DC` | "held credits", warm callouts |
| `--ochre` | `#A97A2C` | warning text |
| `--brick` | `#A4473B` | destructive / error |

**Cover palette** (typographic covers and illustration spines): `#526B55` sage · `#C98F6B` clay · `#2F332C` ink · `#6E3B36` oxblood · `#C89B4A` ochre · `#4E5D63` slate · `#C9A39A` rose · `#5E6B45` moss · `#E9E2D3` bone. The tone is picked deterministically from a hash of `bookId`, so a book always has the same cover. Clay, ochre, rose and bone covers use ink text; the rest use white (all pairs ≥ 4.5:1).

Rules: no gradients except the 1px inner highlight on covers; no neon; no blue/purple; shadows only on hover lift and overlays.

## 3. Typography

- **Display / book titles:** DM Serif Display (400, italic). Used for headings and book titles only.
- **UI / body:** DM Sans (400, 500, 600) with `font-variant-numeric: tabular-nums` for credits, counts, and dates.

| Role | Desktop | Mobile | Font |
|---|---|---|---|
| Display | 64/1.02, −0.02em | 40/1.05 | Serif |
| H1 | 44/1.1 | 32/1.12 | Serif |
| H2 | 32/1.15 | 26/1.2 | Serif |
| H3 | 22/1.25 | 20/1.25 | Serif |
| Book title (card) | 18/1.25 | 17/1.25 | Serif |
| Body L | 18/1.6 | 17/1.6 | Sans 400 |
| Body | 16/1.55 | 16/1.55 | Sans 400 |
| Small | 14/1.45 | 14/1.45 | Sans 400/500 |
| Kicker | 12/1.2, +0.12em, uppercase | same | Sans 600 |

Italic serif is the "voice" accent: one emphasized phrase per headline at most ("It should find its *next reader*.").

## 4. Space, shape, elevation

- 4px base unit. Scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128.
- Containers: 1200px content, 720px reading/forms. Gutters: 16px on mobile, 24px on tablet, 32px on desktop.
- Radius: **4px** on covers (books have near-square corners), **10px** on cards and inputs, **14px** on dialogs and sheets, full radius only for chips and avatars. No oversized pill cards.
- Borders: 1px `--line` is the default separation. Prefer a hairline over a shadow.
- Elevation: `--lift: 0 1px 2px rgba(37,39,33,.06), 0 8px 24px -12px rgba(37,39,33,.18)` (hover/overlay only).

## 5. Components (V1 inventory)

Button (primary sage, secondary outline, ghost, destructive, link; sizes 36/44/52; mobile min touch 44) · Input / Textarea / Select / Combobox (typeahead) · Chip (filter, toggle) · CreditChip · ConditionScale · StatusPill (exchange states) · BookCover (photo / typographic) · BookCard (grid, compact row) · ExLibris owner line · Avatar · RatingStars (display) / RatingInput · Stepper (listing + onboarding) · ValuationCard with constrained slider · WalletSummary · LedgerRow · ExchangeTimeline · MeetupCard · ChatBubble · NotificationRow · EmptyState (illustrated spines + serif line) · Skeleton · Toast · Dialog / Sheet (bottom sheet on mobile) · Tabs · Pagination / infinite loader · Top nav · Mobile bottom nav (Discover, Wishlist, **+ List**, Exchanges, Profile) · Footer.

### Status pill mapping
| State | Label | Tone |
|---|---|---|
| REQUESTED / PROPOSED | Requested | clay-tint / clay-deep |
| ACCEPTED | Coordinating | sage-tint / sage |
| READY | Ready to exchange | sage / white |
| AWAITING_CONFIRMATION | Confirm handover | ochre tint |
| COMPLETED | Completed | ink / paper |
| DECLINED, CANCELLED, EXPIRED | (as named) | paper-2 / ink-2 |
| DISPUTED | Under review | brick tint |

## 6. Motion

`motion` (Framer Motion). Durations 120 ms (press), 200 ms (hover/toast), 320 ms (page/modal). Easing `cubic-bezier(.2,.7,.2,1)`.
- Book card hover: lifts 3px, the cover tilts 1.5° on its spine (desktop pointer only).
- Page transitions: 8px fade-up of the content region only, never the nav.
- Modals: scale .98→1 + fade. Mobile sheets slide from the bottom.
- Exchange completion: one soft "page turn" of the status timeline. This is the only celebratory moment.
- `prefers-reduced-motion`: all transforms are disabled, and only opacity fades of ≤ 120 ms remain.

## 7. Voice

Warm, literate, brief. Second person. No exclamation-mark spam (one per screen at most). Books "find readers"; users "give" and "get", never "buy" and "sell".

| Situation | Copy |
|---|---|
| No listings | Your shelf looks a little quiet. Give a book its next home. |
| Empty wishlist | Your next favourite read is waiting to be discovered. |
| No credits | Ready for your next read? List a book to start earning credits. |
| No exchanges | Your next book exchange could start here. |
| No search results | No one has shelved that one yet. Add it to your wishlist and we'll tell you when it arrives. |
| Match found | Looks like you've found a match! |
| Credits held | 300 credits are held for this request. They return to you if it doesn't go ahead. |

## 8. Accessibility

WCAG 2.2 AA: contrast checked per token pair above, visible 2px sage focus ring with 2px offset, every control keyboard reachable, Radix primitives for dialogs/menus, 44px touch targets on mobile, alt text from title + author for covers, form errors linked through `aria-describedby`, and polite live regions for toasts.
