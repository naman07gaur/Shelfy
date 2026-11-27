import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminAction } from "@/components/admin/admin-action";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { StatusPill } from "@/components/exchange/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { resolveDisputeAction } from "@/server/actions/admin";
import { adminListExchanges } from "@/server/services/admin";
import type { ExchangeStatus } from "@/lib/exchange-status";

const FILTERS = [
  "DISPUTED",
  "REQUESTED",
  "PROPOSED",
  "ACCEPTED",
  "READY",
  "AWAITING_CONFIRMATION",
  "COMPLETED",
  "CANCELLED",
  "DECLINED",
  "EXPIRED",
] as const;

async function Exchanges({
  searchParams,
}: {
  searchParams: PageProps<"/admin/exchanges">["searchParams"];
}) {
  const actor = await requireAdminPage();
  const raw = String((await searchParams).status ?? "DISPUTED");
  const status = (FILTERS as readonly string[]).includes(raw)
    ? (raw as (typeof FILTERS)[number])
    : "DISPUTED";
  const rows = await adminListExchanges(actor, status);
  return (
    <>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">
        {FILTERS.map((s) => (
          <Link
            key={s}
            href={`/admin/exchanges?status=${s}` as Route}
            aria-current={s === status ? "page" : undefined}
            className="rounded-full border border-line px-3 py-1 aria-[current=page]:bg-ink aria-[current=page]:text-paper"
          >
            {s.toLowerCase().replace("_", " ")}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-ink-2">No exchanges in this state.</p>
      ) : (
        <AdminTable
          head={[
            "Exchange",
            "Books",
            "People",
            "History",
            status === "DISPUTED" ? "Resolve" : "Updated",
          ]}
        >
          {rows.map((x) => (
            <tr key={x.id}>
              <Td>
                <p className="font-mono text-xs">{x.publicRef}</p>
                <p className="mt-1">{x.type === "CREDIT" ? `${x.creditAmount} credits` : "Swap"}</p>
                <StatusPill status={x.status as ExchangeStatus} className="mt-1" />
              </Td>
              <Td>
                {x.listing.title}
                {x.offeredListing && <> ⇄ {x.offeredListing.title}</>}
              </Td>
              <Td>
                {x.participants.map((p) => (
                  <p key={p.user.id}>
                    <Link className="underline" href={`/admin/users/${p.user.id}` as Route}>
                      {p.user.name}
                    </Link>{" "}
                    <span className="text-ink-2">
                      {p.role.toLowerCase()}
                      {p.confirmedAt && " · confirmed"}
                    </span>
                  </p>
                ))}
              </Td>
              <Td className="max-w-xs">
                {x.disputeReason && (
                  <p className="mb-2 rounded bg-brick-tint px-2 py-1 text-brick">
                    “{x.disputeReason}”
                  </p>
                )}
                <ol className="space-y-0.5 text-xs text-ink-2">
                  {x.events.map((e, i) => (
                    <li key={i}>
                      {dateTime.format(e.createdAt)} · {e.type.toLowerCase().replace("_", " ")}
                      {e.note && `: ${e.note}`}
                    </li>
                  ))}
                </ol>
              </Td>
              <Td>
                {x.status === "DISPUTED" ? (
                  <div className="flex flex-col gap-1.5">
                    <AdminAction
                      label="Complete it"
                      title="Resolve: complete the exchange"
                      description={
                        x.type === "CREDIT"
                          ? "The held credits go to the owner and the book is marked exchanged."
                          : "Both books are marked exchanged."
                      }
                      variant="primary"
                      action={resolveDisputeAction}
                      hidden={{
                        exchangeId: x.id,
                        outcome: "complete",
                        listingOutcome: "AVAILABLE",
                      }}
                      done="Exchange completed"
                    />
                    <AdminAction
                      label="Cancel & refund"
                      title="Resolve: cancel the exchange"
                      description={
                        x.type === "CREDIT"
                          ? "The requester gets their held credits back."
                          : "Neither book changes hands."
                      }
                      variant="destructive"
                      action={resolveDisputeAction}
                      hidden={{ exchangeId: x.id, outcome: "cancel" }}
                      done="Exchange cancelled"
                    >
                      <label className="block text-sm font-medium">
                        The book(s) should be
                        <select
                          name="listingOutcome"
                          className="mt-1 block w-full rounded-card border border-line bg-paper px-3 py-2"
                        >
                          <option value="AVAILABLE">Back on the shelf</option>
                          <option value="HIDDEN">Hidden (breaks guidelines)</option>
                        </select>
                      </label>
                    </AdminAction>
                  </div>
                ) : (
                  <span className="text-ink-2">{dateTime.format(x.updatedAt)}</span>
                )}
              </Td>
            </tr>
          ))}
        </AdminTable>
      )}
    </>
  );
}

export default function AdminExchanges(props: PageProps<"/admin/exchanges">) {
  return (
    <>
      <PageTitle title="Exchanges" lede="Disputed exchanges are frozen until you resolve them." />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Exchanges searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
