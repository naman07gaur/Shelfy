import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { PageTitle } from "@/components/admin/table";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { adminOverview } from "@/server/services/admin";
import { formatCredits } from "@/lib/format";

async function Overview() {
  const actor = await requireAdminPage();
  const o = await adminOverview(actor);
  const cards: { label: string; value: string; href?: Route; alert?: boolean }[] = [
    {
      label: "Open reports",
      value: String(o.openReports),
      href: "/admin/reports",
      alert: o.openReports > 0,
    },
    {
      label: "Disputes to resolve",
      value: String(o.disputes),
      href: "/admin/exchanges",
      alert: o.disputes > 0,
    },
    {
      label: "Exchanges in progress",
      value: String(o.active),
      href: "/admin/exchanges?status=ACCEPTED",
    },
    { label: "Completed exchanges", value: String(o.completed) },
    { label: "Readers", value: String(o.users), href: "/admin/users" },
    { label: "Suspended", value: String(o.suspended), href: "/admin/users?status=SUSPENDED" },
    { label: "Books available", value: String(o.listings), href: "/admin/listings" },
    {
      label: "Credits in circulation",
      value: formatCredits(o.creditsInCirculation),
      href: "/admin/ledger",
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map((c) => {
        const body = (
          <>
            <p className="text-sm text-ink-2">{c.label}</p>
            <p className="tabular mt-1 font-serif text-3xl">{c.value}</p>
          </>
        );
        const cls = `block rounded-card border p-4 ${c.alert ? "border-clay bg-clay-tint/50" : "border-line bg-card"}`;
        return (
          <li key={c.label}>
            {c.href ? (
              <Link href={c.href} className={`${cls} hover:border-line-strong`}>
                {body}
              </Link>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function AdminHome() {
  return (
    <>
      <PageTitle title="Overview" lede="What needs attention, and how the community is doing." />
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <Overview />
      </Suspense>
    </>
  );
}
