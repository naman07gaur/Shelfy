import * as React from "react";
import { cn } from "@/lib/cn";

const widths = {
  content: "max-w-[1200px]",
  reading: "max-w-[720px]",
  narrow: "max-w-[440px]",
} as const;

/** 16px mobile gutter, 24px tablet, 32px desktop. */
export function Container({
  width = "content",
  className,
  ...props
}: React.ComponentProps<"div"> & { width?: keyof typeof widths }) {
  return (
    <div
      className={cn("mx-auto w-full px-4 sm:px-6 lg:px-8", widths[width], className)}
      {...props}
    />
  );
}
