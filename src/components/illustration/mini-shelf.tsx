import { cn } from "@/lib/cn";

/** Three small spines on a ledge — the empty-state motif. */
export function MiniShelf({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "inline-flex h-14 items-end gap-[3px] border-b-[3px] border-shelf px-2",
        className,
      )}
    >
      <i className="h-[34px] w-2.5 rounded-t-[1px] bg-cover-sage" />
      <i className="h-11 w-2.5 rounded-t-[1px] bg-cover-clay" />
      <i className="h-7 w-2.5 rounded-t-[1px] bg-cover-bone" />
      <i className="ml-1 h-9 w-2.5 origin-bottom-right -rotate-[10deg] rounded-t-[1px] bg-cover-oxblood" />
    </div>
  );
}
