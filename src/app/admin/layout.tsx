import Link from "next/link";
import type { Route } from "next";
import { Wordmark } from "@/components/brand/wordmark";
import { Container } from "@/components/layout/container";

export const metadata = {
  title: { default: "Admin", template: "%s · Admin · Shelfy" },
  robots: { index: false },
};

const NAV: { href: Route; label: string }[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/exchanges", label: "Exchanges" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/ledger", label: "Ledger" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/audit", label: "Audit log" },
];

/** Static chrome only; every page checks the admin role itself (requireAdminPage). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b border-line bg-ink text-paper">
        <Container className="flex h-14 items-center justify-between gap-4">
          <span className="flex items-center gap-3">
            <Wordmark className="text-paper" />
            <span className="rounded-full bg-paper/15 px-2 py-0.5 text-xs font-semibold tracking-wide uppercase">
              Admin
            </span>
          </span>
          <Link href="/" className="text-sm text-paper/80 hover:text-paper">
            Back to site
          </Link>
        </Container>
        <Container>
          <nav aria-label="Admin" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <ul className="flex gap-1 pb-2">
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    className="block rounded-full px-3 py-1.5 text-sm whitespace-nowrap text-paper/85 hover:bg-paper/10 hover:text-paper"
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </Container>
      </header>
      <main id="main" className="flex-1">
        <Container className="py-8 md:py-12">{children}</Container>
      </main>
    </>
  );
}
