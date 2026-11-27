import { Suspense } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { Container } from "./container";
import { HeaderAccount, HeaderAccountFallback } from "./header-account";
import { MARKETING_NAV } from "@/lib/site";

/**
 * Site header. The nav is static; the account area streams in behind Suspense
 * because it reads the session. Wallet and notifications join it in later phases.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md supports-[backdrop-filter]:bg-paper/80">
      <Container className="flex h-16 items-center justify-between gap-4 md:h-17">
        <Wordmark />
        <nav aria-label="Primary" className="hidden md:block">
          <ul className="flex gap-8 text-[0.9375rem] text-ink-2">
            {MARKETING_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="rounded-sm transition-colors hover:text-ink">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Suspense fallback={<HeaderAccountFallback />}>
          <HeaderAccount />
        </Suspense>
      </Container>
    </header>
  );
}
