import { BookmarkGlyph } from "@/components/brand/bookmark-glyph";
import { formatCredits } from "@/lib/format";
import { cn } from "@/lib/cn";

const sizes = {
  sm: "text-[0.8125rem] gap-1",
  md: "text-[0.9375rem] gap-1.5",
  lg: "text-[1.75rem] gap-2",
} as const;

/** Credits are never shown with a ₹ sign. Screen readers hear "300 credits". */
export function CreditChip({
  value,
  size = "md",
  className,
}: {
  value: number;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tabular inline-flex items-center font-semibold whitespace-nowrap",
        sizes[size],
        className,
      )}
    >
      <BookmarkGlyph />
      <span aria-hidden>{formatCredits(value)}</span>
      <span className="sr-only">{formatCredits(value)} credits</span>
    </span>
  );
}
