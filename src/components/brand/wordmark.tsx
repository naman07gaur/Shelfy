import Link from "next/link";
import { cn } from "@/lib/cn";

export function Wordmark({ className, href = "/" }: { className?: string; href?: "/" | null }) {
  const mark = (
    <span className={cn("font-serif text-[1.75rem] leading-none tracking-[-0.01em]", className)}>
      Shelfy<span className="text-clay">.</span>
    </span>
  );
  if (!href) return mark;
  return (
    <Link href={href} aria-label="Shelfy home" className="rounded-sm">
      {mark}
    </Link>
  );
}
