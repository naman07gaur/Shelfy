import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/layout/container";
import { SectionHeading } from "@/components/layout/section-heading";
import { SiteHeader } from "@/components/layout/site-header";
import { BookCard } from "@/components/book/book-card";
import { BookCover } from "@/components/book/book-cover";
import { CreditChip } from "@/components/book/credit-chip";
import { ConditionScale } from "@/components/book/condition-scale";
import { StatusPill } from "@/components/exchange/status-pill";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SAMPLE_SHELF } from "@/content/sample-shelf";
import { CONDITIONS } from "@/lib/conditions";
import { EXCHANGE_STATUS_UI, type ExchangeStatus } from "@/lib/exchange-status";
import { COVER_TONES } from "@/lib/cover-tone";
import { GalleryInteractive } from "./interactive";

export const metadata: Metadata = { title: "UI gallery", robots: { index: false } };

/** Development-only component gallery. 404s in production. */
export default function UiGalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <>
      <SiteHeader />
      <main id="main">
        <Container className="space-y-20 py-14">
          <SectionHeading
            as="h1"
            kicker="Dev only"
            title="Shelfy UI gallery"
            lede="Every primitive in its real styling. Not linked from the product."
          />

          <Section title="Buttons">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Request this book</Button>
              <Button variant="secondary">Add to wishlist</Button>
              <Button variant="quiet">Filters</Button>
              <Button variant="ghost">Cancel</Button>
              <Button variant="destructive">Cancel exchange</Button>
              <Button variant="link">View profile</Button>
              <Button disabled>Publishing…</Button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
            </div>
          </Section>

          <Section title="Form fields">
            <div className="grid max-w-2xl gap-6 md:grid-cols-2">
              <Field id="g-title" label="Book title">
                {(a) => <Input {...a} defaultValue="Atomic Habits" />}
              </Field>
              <Field
                id="g-mrp"
                label="Original price (MRP)"
                error="MRP should be between ₹50 and ₹10,000."
              >
                {(a) => <Input {...a} defaultValue="₹12" inputMode="numeric" />}
              </Field>
              <Field id="g-cat" label="Category">
                {(a) => (
                  <Select {...a} defaultValue="self-help">
                    <option value="fiction">Fiction</option>
                    <option value="self-help">Self-help</option>
                  </Select>
                )}
              </Field>
              <Field id="g-ed" label="Edition" optional hint="As printed on the copyright page.">
                {(a) => <Input {...a} placeholder="e.g. 2nd edition" />}
              </Field>
              <Field id="g-desc" label="Description" className="md:col-span-2">
                {(a) => (
                  <Textarea
                    {...a}
                    placeholder="What should the next reader know about this copy?"
                  />
                )}
              </Field>
            </div>
          </Section>

          <GalleryInteractive />

          <Section title="Credits · condition · status">
            <div className="flex flex-wrap items-center gap-6">
              <CreditChip value={300} size="sm" />
              <CreditChip value={300} />
              <CreditChip value={1250} size="lg" />
            </div>
            <div className="mt-6 flex flex-wrap gap-6">
              {CONDITIONS.map((c) => (
                <ConditionScale key={c.value} condition={c.value} />
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              {(Object.keys(EXCHANGE_STATUS_UI) as ExchangeStatus[]).map((s) => (
                <StatusPill key={s} status={s} />
              ))}
            </div>
          </Section>

          <Section title="Typographic covers">
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-9">
              {COVER_TONES.map((t, i) => (
                <BookCover
                  key={t.name}
                  title={SAMPLE_SHELF[i % SAMPLE_SHELF.length].title}
                  author={SAMPLE_SHELF[i % SAMPLE_SHELF.length].author}
                  seed={`tone-${i}`}
                />
              ))}
            </div>
          </Section>

          <Section title="Book cards">
            <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
              {SAMPLE_SHELF.slice(0, 4).map((b) => (
                <li key={b.id}>
                  <BookCard book={b} href="/dev/ui" />
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Feedback">
            <div className="grid gap-6 md:grid-cols-2">
              <EmptyState
                title="Your shelf looks a little quiet. Give a book its next home."
                body="Most readers list their first book in under two minutes."
                action={<Button>List a book</Button>}
              />
              <div className="space-y-4">
                <Callout tone="clay">
                  300 credits are held for this request. They return to you if it doesn’t go ahead.
                </Callout>
                <Callout tone="sage">Looks like you’ve found a match!</Callout>
                <Callout tone="brick">
                  We couldn’t reach the server. Check your connection and try again.
                </Callout>
                <div className="space-y-2 pt-2" aria-label="Loading example">
                  <Skeleton className="h-40 w-32" />
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            </div>
          </Section>
        </Container>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="mb-6 type-kicker">{title}</h2>
      {children}
    </section>
  );
}
