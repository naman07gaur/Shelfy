import * as React from "react";
import { MiniShelf } from "@/components/illustration/mini-shelf";
import { cn } from "@/lib/cn";

/** Warm, specific empty states — never "No data found". Copy lives in DESIGN_SYSTEM.md §7. */
export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-12 text-center",
        className,
      )}
    >
      <MiniShelf className="mb-5" />
      <h3 className="max-w-[20em] type-h3 text-balance">{title}</h3>
      {body && <p className="mt-2 max-w-[32em] text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
