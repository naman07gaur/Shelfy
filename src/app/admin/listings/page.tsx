import { Suspense } from "react";
import Link from "next/link";
import type { Route } from "next";
import { AdminAction } from "@/components/admin/admin-action";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { SearchForm } from "@/components/admin/search-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { moderateListingAction } from "@/server/actions/admin";
import { adminListListings } from "@/server/services/admin";
import { formatRupees } from "@/lib/format";

const STATUSES = [
  "AVAILABLE",
  "PAUSED",
  "RESERVED",
  "EXCHANGED",
  "HIDDEN",
  "REJECTED",
  "REMOVED",
] as const;
type S = (typeof STATUSES)[number];

const ACTIONS: Record<S, ("hide" | "unhide" | "reject" | "remove")[]> = {
  AVAILABLE: ["hide", "reject", "remove"],
  PAUSED: ["hide", "reject", "remove"],
  HIDDEN: ["unhide", "reject", "remove"],
  REJECTED: ["unhide", "remove"],
  RESERVED: [],
  EXCHANGED: [],
  REMOVED: [],
};

async function Listings({
  searchParams,
}: {
  searchParams: PageProps<"/admin/listings">["searchParams"];
}) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (STATUSES as readonly string[]).includes(String(sp.status))
    ? (sp.status as S)
    : undefined;
  const rows = await adminListListings(actor, status, q);
  return (
    <>
      <SearchForm action="/admin/listings" q={q} placeholder="Title or author">
        <select
          name="status"
          defaultValue={status ?? ""}
          className="h-10 rounded-full border border-line bg-card px-3 text-sm"
        >
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.toLowerCase()}
            </option>
          ))}
        </select>
      </SearchForm>
      <AdminTable head={["Book", "Owner", "Value", "Status", "Actions"]}>
        {rows.map((l) => (
          <tr key={l.id}>
            <Td>
              <Link className="font-medium underline" href={`/books/${l.id}` as Route}>
                {l.title}
              </Link>
              <p className="text-ink-2">
                {l.author} · listed {dateTime.format(l.createdAt)}
              </p>
              {l._count.reports > 0 && <p className="text-brick">{l._count.reports} reports</p>}
            </Td>
            <Td>
              <Link className="underline" href={`/admin/users/${l.owner.id}` as Route}>
                {l.owner.name}
              </Link>
            </Td>
            <Td className="tabular">
              {l.creditValue} cr
              <br />
              <span className="text-ink-2">MRP {formatRupees(l.mrpPaise)}</span>
            </Td>
            <Td>
              {l.status.toLowerCase()}
              {l.featuredAt && <p className="text-sage">featured</p>}
              {l.moderationNote && <p className="max-w-[16rem] text-ink-2">“{l.moderationNote}”</p>}
            </Td>
            <Td>
              <div className="flex flex-wrap gap-1.5">
                {l.status === "AVAILABLE" && (
                  <AdminAction
                    label={l.featuredAt ? "Unfeature" : "Feature"}
                    title={l.featuredAt ? "Remove from Featured" : "Feature on Discover"}
                    action={moderateListingAction}
                    hidden={{ listingId: l.id, action: l.featuredAt ? "unfeature" : "feature" }}
                    done="Updated"
                  />
                )}
                {ACTIONS[l.status as S].map((a) => (
                  <AdminAction
                    key={a}
                    label={a[0]!.toUpperCase() + a.slice(1)}
                    title={`${a[0]!.toUpperCase() + a.slice(1)} “${l.title}”`}
                    description={
                      a === "unhide"
                        ? "It goes back on the shelf."
                        : "Open requests on it are declined and credits returned. The reason is shown to the owner."
                    }
                    variant={a === "unhide" ? "quiet" : "destructive"}
                    action={moderateListingAction}
                    hidden={{ listingId: l.id, action: a }}
                    done="Listing updated"
                  />
                ))}
                {ACTIONS[l.status as S].length === 0 && l.status !== "AVAILABLE" && (
                  <span className="text-xs text-ink-2">
                    In an exchange or closed. Use Exchanges.
                  </span>
                )}
              </div>
            </Td>
          </tr>
        ))}
      </AdminTable>
    </>
  );
}

export default function AdminListings(props: PageProps<"/admin/listings">) {
  return (
    <>
      <PageTitle
        title="Listings"
        lede="Post-moderation: books go live immediately; take down anything that breaks the guidelines."
      />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Listings searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
