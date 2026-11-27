import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { Container } from "./container";
import { FOOTER_NAV, SITE } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-line pt-14 pb-16 text-sm text-ink-2">
      <Container className="grid gap-10 md:grid-cols-[1fr_auto]">
        <div className="max-w-sm">
          <Wordmark className="text-2xl text-ink" />
          <p className="mt-3 font-serif text-lg leading-snug text-ink">{SITE.tagline}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-10 gap-y-3 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
            {FOOTER_NAV.map((l) => (
              <li key={l.label}>
                <Link href={l.href} className="rounded-sm transition-colors hover:text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="text-xs md:col-span-2">
          Made in India for readers everywhere. Credits are used only within Shelfy and can’t be
          withdrawn or exchanged for cash.
        </p>
      </Container>
    </footer>
  );
}
