import { EXCHANGE_STATUS_UI, type ExchangeStatus, type StatusTone } from "@/lib/exchange-status";
import { cn } from "@/lib/cn";

const toneClass: Record<StatusTone, string> = {
  clay: "bg-clay-tint text-clay-deep",
  sage: "bg-sage-tint text-sage",
  "sage-solid": "bg-sage text-white",
  ochre: "bg-ochre-tint text-ochre",
  ink: "bg-ink text-paper",
  muted: "bg-paper-2 text-ink-2",
  brick: "bg-brick-tint text-brick",
};

export function StatusPill({ status, className }: { status: ExchangeStatus; className?: string }) {
  const s = EXCHANGE_STATUS_UI[status];
  return (
    <span
      className={cn(
        "inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
        toneClass[s.tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {s.label}
    </span>
  );
}
