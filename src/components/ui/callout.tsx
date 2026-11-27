import * as React from "react";
import { cn } from "@/lib/cn";

const tones = {
  neutral: "bg-paper-2 text-ink",
  sage: "bg-sage-tint text-ink",
  clay: "bg-clay-tint text-ink",
  brick: "bg-brick-tint text-brick",
} as const;

export function Callout({
  tone = "neutral",
  className,
  ...props
}: React.ComponentProps<"div"> & { tone?: keyof typeof tones }) {
  return (
    <div
      className={cn("rounded-card px-4 py-3 text-sm leading-relaxed", tones[tone], className)}
      {...props}
    />
  );
}
