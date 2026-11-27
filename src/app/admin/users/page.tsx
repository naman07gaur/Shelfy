import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { SearchForm } from "@/components/admin/search-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { adminListUsers } from "@/server/services/admin";

async function Users({
  searchParams,
}: {
  searchParams: PageProps<"/admin/users">["searchParams"];
}) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = sp.status === "SUSPENDED" || sp.status === "ACTIVE" ? sp.status : undefined;
  const users = await adminListUsers(actor, q, status);
  return (
    <>
      <SearchForm action="/admin/users" q={q} placeholder="Email, name or handle">
        <select
          name="status"
          defaultValue={status ?? ""}
          className="h-10 rounded-full border border-line bg-card px-3 text-sm"
        >
          <option value="">Everyone</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </SearchForm>
      <AdminTable head={["Reader", "Status", "Wallet", "Activity", "Joined"]}>
        {users.map((u) => (
          <tr key={u.id}>
            <Td>
              <Link href={`/admin/users/${u.id}` as Route} className="font-medium underline">
                {u.name}
              </Link>
              {u.role === "ADMIN" && (
                <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-xs text-paper">
                  admin
                </span>
              )}
              <p className="text-ink-2">
                {u.email}
                {!u.emailVerified && " · unverified"}
              </p>
              {u.profile && <p className="text-ink-2">@{u.profile.handle}</p>}
            </Td>
            <Td className={u.status === "SUSPENDED" ? "font-semibold text-brick" : ""}>
              {u.status.toLowerCase()}
            </Td>
            <Td className="tabular">
              {u.wallet ? `${u.wallet.available} (+${u.wallet.reserved} held)` : "—"}
            </Td>
            <Td className="text-ink-2">
              {u._count.listings} listings · {u.profile?.completedExchangeCount ?? 0} done ·{" "}
              {u.profile?.cancellationCount ?? 0} cancelled
              {u._count.reportsAgainst > 0 && (
                <p className="text-brick">{u._count.reportsAgainst} reports</p>
              )}
            </Td>
            <Td className="whitespace-nowrap text-ink-2">{dateTime.format(u.createdAt)}</Td>
          </tr>
        ))}
      </AdminTable>
    </>
  );
}

export default function AdminUsers(props: PageProps<"/admin/users">) {
  return (
    <>
      <PageTitle title="Users" />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Users searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
