import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-[shimmer_1.4s_linear_infinite] rounded-md bg-[linear-gradient(90deg,var(--color-paper-2)_0,#f6f4ee_50%,var(--color-paper-2)_100%)] bg-size-[200%_100%]",
        className,
      )}
    />
  );
}
