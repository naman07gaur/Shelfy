import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { AdminAction } from "@/components/admin/admin-action";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { adjustWalletAction, userStatusAction } from "@/server/actions/admin";
import { adminGetUser } from "@/server/services/admin";
import { ServiceError } from "@/server/services/errors";

async function UserDetail({ params }: { params: PageProps<"/admin/users/[id]">["params"] }) {
  const actor = await requireAdminPage();
  const { id } = await params;
  const u = await adminGetUser(actor, id).catch((e) => {
    if (e instanceof ServiceError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const avg = u.profile?.ratingCount
    ? (u.profile.ratingSum / u.profile.ratingCount).toFixed(1)
    : "—";
  return (
    <div className="space-y-8">
      <PageTitle
        title={u.name}
        lede={`${u.email} · ${u.role.toLowerCase()} · joined ${dateTime.format(u.createdAt)}`}
      />
      {u.status === "SUSPENDED" && <Callout tone="brick">Suspended: {u.suspendedReason}</Callout>}
      <div className="flex flex-wrap gap-2">
        {u.profile && (
          <Link href={`/u/${u.profile.handle}` as Route} className="text-sm underline">
            Public profile
          </Link>
        )}
        {u.status === "ACTIVE" ? (
          <AdminAction
            label="Suspend"
            title={`Suspend ${u.name}?`}
            description="They're signed out everywhere, can't log in, and their books disappear from Discover."
            variant="destructive"
            action={userStatusAction}
            hidden={{ userId: u.id, suspend: "1" }}
            done="Suspended"
          />
        ) : (
          <AdminAction
            label="Lift suspension"
            title={`Restore ${u.name}?`}
            action={userStatusAction}
            hidden={{ userId: u.id, suspend: "0" }}
            done="Suspension lifted"
          />
        )}
        <AdminAction
          label="Adjust credits"
          title="Adjust credits"
          description="Positive adds, negative removes. Can't take the balance below zero."
          action={adjustWalletAction}
          hidden={{ userId: u.id }}
          done="Wallet adjusted"
        >
          <label className="block text-sm font-medium">
            Credits (e.g. 50 or -20)
            <input
              name="delta"
              type="number"
              step={1}
              required
              className="mt-1 block h-11 w-full rounded-card border border-line bg-paper px-3"
            />
          </label>
        </AdminAction>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Available", u.wallet?.available ?? 0],
          ["Held", u.wallet?.reserved ?? 0],
          ["Earned", u.wallet?.totalEarned ?? 0],
          ["Spent", u.wallet?.totalSpent ?? 0],
          ["Completed", u.profile?.completedExchangeCount ?? 0],
          ["Cancelled", u.profile?.cancellationCount ?? 0],
          ["Rating", `${avg} (${u.profile?.ratingCount ?? 0})`],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-card border border-line bg-card p-3">
            <dt className="text-xs text-ink-2">{k}</dt>
            <dd className="tabular font-serif text-2xl">{v}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h2 className="mb-3 type-h3">Ledger</h2>
        <AdminTable head={["When", "Type", "Δ available", "Δ held", "After", "Description", "Key"]}>
          {u.transactions.map((t) => (
            <tr key={t.id}>
              <Td className="whitespace-nowrap text-ink-2">{dateTime.format(t.createdAt)}</Td>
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
      </section>
      <section>
        <h2 className="mb-3 type-h3">Listings</h2>
        <ul className="space-y-1 text-sm">
          {u.listings.map((l) => (
            <li key={l.id}>
              <Link className="underline" href={`/books/${l.id}` as Route}>
                {l.title}
              </Link>{" "}
              · {l.status.toLowerCase()} · {l.creditValue} credits
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 type-h3">Reports about them</h2>
        <ul className="space-y-1 text-sm">
          {u.reports.length ? (
            u.reports.map((r) => (
              <li key={r.id}>
                {dateTime.format(r.createdAt)} · {r.type} · {r.reason} · {r.status.toLowerCase()}
              </li>
            ))
          ) : (
            <li className="text-ink-2">None.</li>
          )}
        </ul>
      </section>
    </div>
  );
}

export default function AdminUser(props: PageProps<"/admin/users/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <UserDetail params={props.params} />
    </Suspense>
  );
}
