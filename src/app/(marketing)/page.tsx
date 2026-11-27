import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/layout/container";
import { Kicker, SectionHeading } from "@/components/layout/section-heading";
import { ShelfScene } from "@/components/illustration/shelf-scene";
import { MiniShelf } from "@/components/illustration/mini-shelf";
import { BookCard } from "@/components/book/book-card";
import { BookCover } from "@/components/book/book-cover";
import { CreditChip } from "@/components/book/credit-chip";
import { ConditionScale } from "@/components/book/condition-scale";
import { Reveal } from "@/components/motion/reveal";
import { SAMPLE_SHELF } from "@/content/sample-shelf";
import { env } from "@/config/env";
import { getLandingShelf } from "@/server/services/search";
import type { Route } from "next";

export default function HomePage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <FeaturedShelf showSample={env.SHOW_DEMO_CONTENT} />
      <CreditsExplainer />
      <Community />
      <FinalCta />
    </>
  );
}

function Hero() {
  return (
    <section>
      <Container className="grid items-center gap-12 pt-12 pb-18 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-24 lg:pb-28">
        <div className="min-w-0">
          <Kicker>A reading community</Kicker>
          <h1 className="mt-5 type-display text-balance">
            A book shouldn’t end on your shelf. It should find its{" "}
            <em className="text-sage">next reader.</em>
          </h1>
          <p className="mt-5 max-w-[34em] type-lede">
            Give your old reads a new home. Discover books from readers around you, exchange
            stories, and keep your next chapter going.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/discover">Explore Books</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/signup">List a Book</Link>
            </Button>
          </div>
        </div>
        <ShelfScene className="min-w-0" />
      </Container>
    </section>
  );
}

const STEPS = [
  {
    n: "01",
    title: "List what you’ve read.",
    body: "Add a few details and real photos. Shelfy suggests a fair credit value from the book’s price and condition.",
  },
  {
    n: "02",
    title: "Earn credits when someone gets your book.",
    body: "Meet nearby or ship it your way. Once you both confirm the handover, the credits are yours.",
  },
  {
    n: "03",
    title: "Discover your next read using those credits.",
    body: "Browse shelves around you, or swap directly when someone wants your book and has the one you want.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="border-t border-line py-18 lg:py-24">
      <Container>
        <SectionHeading
          kicker="No. 01 — How it works"
          title="Three steps, and your shelf starts moving."
        />
        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.n}>
              <Reveal delay={i * 0.06}>
                <span className="font-serif text-5xl text-clay italic">{s.n}</span>
                <h3 className="mt-4 max-w-[16em] type-h3 text-balance">{s.title}</h3>
                <p className="mt-3 max-w-[30em] text-ink-2">{s.body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

/** Real listings once there are enough to look like a shelf; until then the labelled sample (dev) or an invitation. */
async function FeaturedShelf({ showSample }: { showSample: boolean }) {
  const real = await getLandingShelf(8);
  if (real.length >= 4) {
    return (
      <section id="featured" className="scroll-mt-20 border-t border-line py-18 lg:py-24">
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHeading
              kicker="No. 02 — On the shelves"
              title="Recently shelved by readers"
              lede="Every book here is someone’s finished favourite, looking for the next person to love it."
            />
            <Button asChild variant="quiet">
              <Link href="/discover">See every book</Link>
            </Button>
          </div>
          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4 lg:gap-y-12">
            {real.map((b, i) => (
              <li key={b.id} className={i >= 6 ? "hidden lg:block" : undefined}>
                <BookCard book={b} href={`/books/${b.id}` as Route} />
              </li>
            ))}
          </ul>
        </Container>
      </section>
    );
  }
  return (
    <section id="featured" className="scroll-mt-20 border-t border-line py-18 lg:py-24">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            kicker="No. 02 — On the shelves"
            title="Recently shelved by readers"
            lede="Every book here is someone’s finished favourite, looking for the next person to love it."
          />
          {showSample && (
            <span className="rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-2">
              Sample shelf · real listings appear at launch
            </span>
          )}
        </div>

        {showSample ? (
          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4 lg:gap-y-12">
            {SAMPLE_SHELF.map((b, i) => (
              <li key={b.id} className={i >= 6 ? "hidden lg:block" : undefined}>
                <BookCard book={b} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-12 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-14 text-center">
            <MiniShelf className="mb-5" />
            <h3 className="max-w-[20em] type-h3 text-balance">
              The first shelves are being stocked.
            </h3>
            <p className="mt-2 max-w-[32em] text-sm text-ink-2">
              Be one of the first readers to list a book, and it could be the first thing your
              neighbours discover.
            </p>
            <Button asChild className="mt-6">
              <Link href="/signup">List a book</Link>
            </Button>
          </div>
        )}
      </Container>
    </section>
  );
}

function CreditsExplainer() {
  return (
    <section className="border-t border-line bg-paper-2/60 py-18 lg:py-24">
      <Container className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <SectionHeading
            kicker="No. 03 — Credits, not cash"
            title="Fair values, set by the book, not by haggling."
            lede="Shelfy suggests a credit value from the book’s original price and condition. Owners can nudge it a little either way, never more. Credits only move when both readers confirm the book changed hands."
          />
          <ul className="mt-8 space-y-3 text-[0.9375rem]">
            {[
              "Credits are held, not spent, while a request is pending.",
              "If an exchange doesn’t happen, held credits come straight back.",
              "Swap book-for-book directly when you each want the other’s copy, with no credits needed.",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-sage" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <Reveal>
          <figure className="rounded-card border border-line bg-card p-6 shadow-lift sm:p-8">
            <div className="flex items-start gap-5">
              <BookCover
                title="Atomic Habits"
                author="James Clear"
                seed="sample-atomic-habits"
                className="w-20 shrink-0 sm:w-24"
              />
              <div className="min-w-0 flex-1">
                <p className="type-kicker">Example valuation</p>
                <p className="mt-2 type-h3">Atomic Habits</p>
                <ConditionScale condition="VERY_GOOD" className="mt-2" />
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-line py-5 text-sm">
              <div>
                <dt className="text-ink-2">Original price</dt>
                <dd className="tabular mt-0.5 font-medium">₹599</dd>
              </div>
              <div>
                <dt className="text-ink-2">Condition</dt>
                <dd className="mt-0.5 font-medium">Very Good</dd>
              </div>
              <div>
                <dt className="text-ink-2">Suggested value</dt>
                <dd className="mt-0.5">
                  <CreditChip value={300} />
                </dd>
              </div>
              <div>
                <dt className="text-ink-2">Owner can choose</dt>
                <dd className="tabular mt-0.5 font-medium">270 – 330 credits</dd>
              </div>
            </dl>
            <figcaption className="mt-4 text-[0.8125rem] text-ink-2">
              Suggested value based on the book’s original price and condition. It isn’t a market
              price.
            </figcaption>
          </figure>
        </Reveal>
      </Container>
    </section>
  );
}

const LINES = [
  "Give your books a second life.",
  "Read more. Spend less. Share stories.",
  "One reader’s old favourite is another reader’s next obsession.",
  "Good stories deserve to travel.",
];

function Community() {
  return (
    <section className="border-t border-line py-18 lg:py-28">
      <Container>
        <Kicker>No. 04 — The community</Kicker>
        <h2 className="mt-4 max-w-[18em] type-h1 text-balance">
          Your next favourite book might already be on{" "}
          <em className="text-sage">someone’s shelf.</em>
        </h2>
        <ul className="mt-14 grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2">
          {LINES.map((line, i) => (
            <li key={line} className="bg-paper p-6 sm:p-8">
              <Reveal delay={i * 0.05}>
                <span className="type-kicker">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-3 font-serif text-2xl leading-snug text-balance">{line}</p>
              </Reveal>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-[40em] text-ink-2">
          Shelfy is for people who believe good books deserve more than one reader. College students
          clearing a semester’s shelf, professionals with a stack of finished non-fiction, and
          fiction lovers who’d rather a story keep moving than gather dust.
        </p>
      </Container>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="border-t border-line">
      <Container className="py-20 text-center lg:py-28">
        <MiniShelf className="mb-8" />
        <h2 className="mx-auto max-w-[14em] type-display text-balance">
          Give your books <em className="text-sage">another story.</em>
        </h2>
        <p className="mx-auto mt-5 max-w-[32em] type-lede">
          Join the readers keeping good books in circulation. It’s free to list.
        </p>
        <Button asChild size="lg" className="mt-9">
          <Link href="/signup">
            Join Shelfy <ArrowRight />
          </Link>
        </Button>
      </Container>
    </section>
  );
}
