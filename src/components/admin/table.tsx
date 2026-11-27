import { cn } from "@/lib/cn";

/** Dense, scrollable table for admin lists. */
export function AdminTable({
  head,
  children,
  className,
}: {
  head: string[];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    // Focusable so keyboard users can scroll wide tables sideways.
    <div
      tabIndex={0}
      role="region"
      aria-label={`Table: ${head.filter(Boolean).join(", ")}`}
      className={cn(
        "overflow-x-auto rounded-card border border-line bg-card focus-visible:ring-2 focus-visible:ring-sage",
        className,
      )}
    >
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-line bg-paper-2 text-xs tracking-wide text-ink-2 uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line align-top">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
  <td className={cn("px-3 py-2.5", className)}>{children}</td>
);

export function PageTitle({ title, lede }: { title: string; lede?: string }) {
  return (
    <div className="mb-6">
      <h1 className="type-h2">{title}</h1>
      {lede && <p className="mt-1 text-ink-2">{lede}</p>}
    </div>
  );
}

export const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
