import { getCondition, type BookCondition } from "@/lib/conditions";
import { cn } from "@/lib/cn";

/** Five-segment condition meter. The label carries the meaning; the bars are decorative. */
export function ConditionScale({
  condition,
  showLabel = true,
  className,
}: {
  condition: BookCondition;
  showLabel?: boolean;
  className?: string;
}) {
  const c = getCondition(condition);
  return (
    <span
      className={cn("inline-flex items-center gap-2 text-xs text-ink-2", className)}
      title={c.description}
    >
      <span aria-hidden className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <i
            key={i}
            className={cn("h-1 w-2.5 rounded-full", i <= c.level ? "bg-sage" : "bg-line")}
          />
        ))}
      </span>
      <span className={cn(!showLabel && "sr-only")}>
        <span className="sr-only">Condition: </span>
        {c.label}
      </span>
    </span>
  );
}
