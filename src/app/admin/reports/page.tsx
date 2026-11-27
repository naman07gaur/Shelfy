import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminAction } from "@/components/admin/admin-action";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import {
  closeReportAction,
  moderateListingAction,
  reviewVisibilityAction,
} from "@/server/actions/admin";
import { adminListReports } from "@/server/services/reports";
import { REASON_LABELS } from "@/lib/validation/trust";

const STATUSES = ["OPEN", "RESOLVED", "DISMISSED", "ALL"] as const;

async function Reports({
  searchParams,
}: {
  searchParams: PageProps<"/admin/reports">["searchParams"];
}) {
  const actor = await requireAdminPage();
  const raw = (await searchParams).status;
  const status = (STATUSES as readonly string[]).includes(String(raw))
    ? (raw as (typeof STATUSES)[number])
    : "OPEN";
  const reports = await adminListReports(actor, status);
  return (
    <>
      <nav className="mb-4 flex gap-2 text-sm">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/reports?status=${s}` as Route}
            aria-current={s === status ? "page" : undefined}
            className="rounded-full border border-line px-3 py-1 aria-[current=page]:bg-ink aria-[current=page]:text-paper"
          >
            {s.toLowerCase()}
          </Link>
        ))}
      </nav>
      {reports.length === 0 ? (
        <p className="text-ink-2">Nothing here. 🎉</p>
      ) : (
        <AdminTable head={["Filed", "What", "Reason", "Reporter", "Status / actions"]}>
          {reports.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-ink-2">{dateTime.format(r.createdAt)}</Td>
              <Td>
                <p className="font-medium">{r.type}</p>
                {r.targetListing && (
                  <Link className="underline" href={`/books/${r.targetListing.id}` as Route}>
                    {r.targetListing.title}
                  </Link>
                )}
                {r.targetUser && (
                  <p>
                    <Link className="underline" href={`/admin/users/${r.targetUser.id}` as Route}>
                      {r.targetUser.name}
                    </Link>{" "}
                    <span className="text-ink-2">({r.targetUser.status.toLowerCase()})</span>
                  </p>
                )}
                {r.targetMessage && (
                  <p className="mt-1 rounded bg-paper-2 px-2 py-1">“{r.targetMessage.body}”</p>
                )}
                {r.targetReview && (
                  <p className="mt-1 rounded bg-paper-2 px-2 py-1">
                    {r.targetReview.rating}★ “{r.targetReview.body}”
                    {r.targetReview.isHidden && " (hidden)"}
                  </p>
                )}
                {r.exchange && (
                  <p className="text-ink-2">
                    Exchange {r.exchange.publicRef} · {r.exchange.status.toLowerCase()}
                  </p>
                )}
              </Td>
              <Td>
                <p>{REASON_LABELS[r.reason] ?? r.reason}</p>
                {r.details && <p className="mt-1 max-w-xs text-ink-2">{r.details}</p>}
              </Td>
              <Td>
                {r.reporter.name}
                <br />
                <span className="text-ink-2">{r.reporter.email}</span>
              </Td>
              <Td>
                <p className="mb-2 text-xs font-semibold">
                  {r.status}
                  {r.resolution && `: ${r.resolution}`}
                </p>
                {(r.status === "OPEN" || r.status === "IN_REVIEW") && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.type === "DISPUTE" ? (
                      <Link href="/admin/exchanges" className="text-sm underline">
                        Resolve in Exchanges
                      </Link>
                    ) : (
                      <>
                        {r.targetListing && r.targetListing.status === "AVAILABLE" && (
                          <AdminAction
                            label="Hide listing"
                            title="Hide this listing"
                            variant="destructive"
                            action={moderateListingAction}
                            hidden={{ listingId: r.targetListing.id, action: "hide" }}
                            done="Listing hidden"
                          />
                        )}
                        {r.targetReview && !r.targetReview.isHidden && (
                          <AdminAction
                            label="Hide review"
                            title="Hide this review"
                            variant="destructive"
                            action={reviewVisibilityAction}
                            hidden={{ reviewId: r.targetReview.id, hidden: "1" }}
                            done="Review hidden"
                          />
                        )}
                        <AdminAction
                          label="Resolve"
                          title="Mark as resolved"
                          description="Say what you did."
                          action={closeReportAction}
                          hidden={{ reportId: r.id, outcome: "RESOLVED" }}
                          done="Report resolved"
                        />
                        <AdminAction
                          label="Dismiss"
                          title="Dismiss this report"
                          variant="ghost"
                          action={closeReportAction}
                          hidden={{ reportId: r.id, outcome: "DISMISSED" }}
                          done="Report dismissed"
                        />
                      </>
                    )}
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </AdminTable>
      )}
    </>
  );
}

export default function AdminReports(props: PageProps<"/admin/reports">) {
  return (
    <>
      <PageTitle title="Reports" lede="Oldest open reports first." />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Reports searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
