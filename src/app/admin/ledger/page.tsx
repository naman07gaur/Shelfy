import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { SearchForm } from "@/components/admin/search-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { adminListTransactions } from "@/server/services/admin";
import { reconcileWallets } from "@/server/services/wallet";
import { Callout } from "@/components/ui/callout";

async function Ledger({
  searchParams,
}: {
  searchParams: PageProps<"/admin/ledger">["searchParams"];
}) {
  const actor = await requireAdminPage();
  const q = typeof (await searchParams).q === "string" ? ((await searchParams).q as string) : "";
  const [rows, mismatched] = await Promise.all([
    adminListTransactions(actor, q),
    reconcileWallets(),
  ]);
  return (
    <>
      <Callout tone={mismatched.length ? "brick" : "sage"} className="mb-4">
        {mismatched.length
          ? `${mismatched.length} wallets don’t match their ledger. Investigate before anything else.`
          : "Every wallet balance matches its ledger."}
      </Callout>
      <SearchForm action="/admin/ledger" q={q} placeholder="Email or handle" />
      <AdminTable
        head={["When", "Reader", "Type", "Δ available", "Δ held", "After", "Description", "Key"]}
      >
        {rows.map((t) => (
          <tr key={t.id}>
            <Td className="whitespace-nowrap text-ink-2">{dateTime.format(t.createdAt)}</Td>
            <Td>
              <Link className="underline" href={`/admin/users/${t.wallet.user.id}` as Route}>
                {t.wallet.user.name}
              </Link>
            </Td>
            <Td>{t.type}</Td>
            <Td className="tabular">{t.availableDelta}</Td>
            <Td className="tabular">{t.reservedDelta}</Td>
            <Td className="tabular">
              {t.availableAfter} / {t.reservedAfter}
            </Td>
            <Td>{t.description}</Td>
            <Td className="font-mono text-xs text-ink-2">{t.idempotencyKey}</Td>
          </tr>
        ))}
      </AdminTable>
    </>
  );
}

export default function AdminLedger(props: PageProps<"/admin/ledger">) {
  return (
    <>
      <PageTitle
        title="Ledger"
        lede="Every credit movement, newest first. Entries can't be edited or deleted."
      />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Ledger searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
