import { cn } from "@/lib/cn";

/** The Shelfy credit mark: a notched bookmark. Decorative — always paired with text. */
export function BookmarkGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 10 14" className={cn("h-[0.85em] w-auto fill-clay", className)}>
      <path d="M0 0h10v14L5 10.2 0 14z" />
    </svg>
  );
}
