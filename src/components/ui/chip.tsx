import * as React from "react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/cn";

type ChipProps = React.ComponentProps<"button"> & {
  selected?: boolean;
  /** Render the child (a Link) with chip styles; state is exposed with aria-current. */
  asLink?: boolean;
};

const chip = [
  "inline-flex h-9 shrink-0 items-center rounded-full border border-line bg-card px-3.5 text-sm font-medium whitespace-nowrap text-ink",
  "transition-colors duration-200 hover:border-ink-3",
  "aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper",
  "aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper",
].join(" ");

/** Toggle chip for categories/filters. Buttons use aria-pressed; links use aria-current. */
export function Chip({ selected = false, asLink, className, ...props }: ChipProps) {
  if (asLink) {
    return (
      <Slot.Root
        aria-current={selected ? "page" : undefined}
        className={cn(chip, className)}
        {...(props as React.HTMLAttributes<HTMLElement>)}
      />
    );
  }
  return (
    <button type="button" aria-pressed={selected} className={cn(chip, className)} {...props} />
  );
}
