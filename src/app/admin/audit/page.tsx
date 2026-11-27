import { Suspense } from "react";
import { AdminTable, PageTitle, Td, dateTime } from "@/components/admin/table";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPage } from "@/server/auth/admin-gate";
import { adminListAuditLog } from "@/server/services/admin";

async function Audit() {
  const actor = await requireAdminPage();
  const rows = await adminListAuditLog(actor);
  return (
    <AdminTable head={["When", "Admin", "Action", "Target", "Change", "Reason"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <Td className="whitespace-nowrap text-ink-2">{dateTime.format(r.createdAt)}</Td>
          <Td>{r.admin.name}</Td>
          <Td className="font-mono text-xs">{r.action}</Td>
          <Td className="text-xs">
            {r.targetType}
            <br />
            <span className="font-mono text-ink-2">{r.targetId}</span>
          </Td>
          <Td className="max-w-xs font-mono text-[0.6875rem] break-all text-ink-2">
            {r.before != null && <p>before: {JSON.stringify(r.before)}</p>}
            {r.after != null && <p>after: {JSON.stringify(r.after)}</p>}
          </Td>
          <Td>{r.reason}</Td>
        </tr>
      ))}
    </AdminTable>
  );
}

export default function AdminAudit() {
  return (
    <>
      <PageTitle title="Audit log" lede="Every admin action, with its reason. Append-only." />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Audit />
      </Suspense>
    </>
  );
}
