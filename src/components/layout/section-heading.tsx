import * as React from "react";
import { cn } from "@/lib/cn";

/** Editorial section opener: "No. 01 — How it works" + serif title + optional lede. */
export function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-3 type-kicker", className)}>
      {children}
      <span aria-hidden className="h-px max-w-30 flex-1 bg-line" />
    </p>
  );
}

export function SectionHeading({
  kicker,
  title,
  lede,
  as: Tag = "h2",
  className,
}: {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  lede?: React.ReactNode;
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <div className={cn("max-w-[40em]", className)}>
      {kicker && <Kicker>{kicker}</Kicker>}
      <Tag className={cn(Tag === "h1" ? "type-h1" : "type-h2", kicker && "mt-3.5", "text-balance")}>
        {title}
      </Tag>
      {lede && <p className="mt-3 type-lede">{lede}</p>}
    </div>
  );
}
