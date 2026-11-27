import type { Metadata } from "next";
import { ProsePage, ProseSection } from "@/components/layout/prose-page";
import { CONDITIONS } from "@/lib/conditions";
import { CONDITION_FACTORS, CREDIT_PACKAGES, VALUATION_DEFAULTS } from "@/config/business-defaults";
import { formatRupees } from "@/lib/format";

export const metadata: Metadata = { title: "How it works" };

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function HowItWorksPage() {
  return (
    <ProsePage
      kicker="How it works"
      title="List a book. Earn credits. Find your next read."
      lede="Everything on Shelfy runs on one simple loop, and on readers trusting each other. Here’s exactly how it works."
    >
      <ProseSection title="1. List a book you’ve finished">
        <p>
          Add the title, author, original price (MRP) and a few real photos, then pick its condition
          honestly. Shelfy suggests a credit value. You can adjust it by up to{" "}
          {pct(VALUATION_DEFAULTS.adjustPct)} either way.
        </p>
        <p>
          The suggested value is the original price multiplied by a condition factor, rounded to the
          nearest {VALUATION_DEFAULTS.roundTo}:
        </p>
        <ul>
          {CONDITIONS.map((c) => (
            <li key={c.value}>
              <strong>{c.label}</strong> ({pct(CONDITION_FACTORS[c.value])} of MRP): {c.description}
            </li>
          ))}
        </ul>
        <p>
          For example, a ₹599 book in Very Good condition is suggested at 300 credits. It’s a fair
          starting point, not a market price.
        </p>
      </ProseSection>

      <ProseSection title="2. Someone requests it">
        <p>
          When a reader requests your book, their credits are <strong>held</strong>, not spent. If
          you accept, a private conversation opens so you can agree on a meetup or shipping. If you
          decline, or the request expires, their credits go straight back.
        </p>
      </ProseSection>

      <ProseSection title="3. Hand it over and confirm">
        <ul>
          <li>
            <strong>Local meetup:</strong> agree on a public place such as a café, library or metro
            station. Shelfy never shows anyone’s home address.
          </li>
          <li>
            <strong>Long distance:</strong> Shelfy connects readers. Shipping arrangements and
            associated costs are agreed directly between users.
          </li>
        </ul>
        <p>
          Once the book changes hands, you both confirm. That’s when the credits move to you. If one
          person forgets, the exchange completes automatically a week after the first confirmation,
          unless someone reports a problem for our team to review.
        </p>
      </ProseSection>

      <ProseSection title="4. Or swap directly">
        <p>
          If you have a book someone wants, and they have one on your wishlist, Shelfy will point
          out the match. You can swap book-for-book with no credits involved. We show any difference
          in value so you can both decide, and we never deduct anything silently.
        </p>
      </ProseSection>

      <ProseSection title="About credits">
        <ul>
          <li>Credits are used only within Shelfy and can’t be withdrawn or converted to cash.</li>
          <li>
            Credits can’t be sent directly to other readers; they only move through exchanges.
          </li>
          <li>New readers receive a small welcome balance after verifying their email.</li>
          <li>
            Buying credits is coming later (
            {CREDIT_PACKAGES.map((p) => `${formatRupees(p.pricePaise)} → ${p.credits}`).join(", ")}
            ). It isn’t available yet.
          </li>
        </ul>
      </ProseSection>
    </ProsePage>
  );
}
