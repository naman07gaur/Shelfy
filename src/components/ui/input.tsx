import * as React from "react";
import { cn } from "@/lib/cn";

export const fieldBase = [
  "w-full rounded-card border border-line bg-paper px-3.5 text-base text-ink placeholder:text-ink-3",
  "transition-[border-color,background-color,box-shadow] duration-200",
  "hover:border-line-strong focus:border-sage focus:bg-card focus:shadow-[0_0_0_3px_var(--color-sage-tint)] focus:outline-none",
  "aria-invalid:border-brick aria-invalid:focus:shadow-[0_0_0_3px_var(--color-brick-tint)]",
  "disabled:cursor-not-allowed disabled:opacity-60",
].join(" ");

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(fieldBase, "h-12", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea className={cn(fieldBase, "min-h-28 py-3 leading-relaxed", className)} {...props} />
  );
}

/** Native select: best mobile experience; styled to match. */
export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(fieldBase, "h-12 appearance-none pr-10", className)} {...props}>
        {children}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 fill-none stroke-ink-2"
        strokeWidth="1.6"
      >
        <path d="m4 6 4 4 4-4" />
      </svg>
    </div>
  );
}
