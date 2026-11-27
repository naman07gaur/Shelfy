"use client";

import * as React from "react";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const overlay =
  "fixed inset-0 z-50 bg-ink/35 data-[state=open]:animate-[fade-in_200ms_ease-out] data-[state=closed]:animate-[fade-out_150ms_ease-in]";

type ContentProps = React.ComponentProps<typeof D.Content> & {
  title: string;
  description?: string;
  /** "center" = modal dialog; "sheet" = bottom sheet on mobile, centred dialog from md up. */
  variant?: "center" | "sheet";
};

export function DialogContent({
  title,
  description,
  variant = "center",
  className,
  children,
  ...props
}: ContentProps) {
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content
        className={cn(
          "fixed z-50 bg-card p-6 shadow-lift focus:outline-none",
          variant === "center" &&
            "top-1/2 left-1/2 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-dialog data-[state=open]:animate-[dialog-in_320ms_var(--ease-page)]",
          variant === "sheet" &&
            "inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-dialog pb-[max(1.5rem,env(safe-area-inset-bottom))] data-[state=open]:animate-[sheet-in_320ms_var(--ease-page)] md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-full md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-dialog md:data-[state=open]:animate-[dialog-in_320ms_var(--ease-page)]",
          className,
        )}
        {...props}
      >
        {variant === "sheet" && (
          <div aria-hidden className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-line md:hidden" />
        )}
        <div className="mb-5 pr-8">
          <D.Title className="type-h3">{title}</D.Title>
          {description ? (
            <D.Description className="mt-1.5 text-sm text-ink-2">{description}</D.Description>
          ) : (
            <D.Description className="sr-only">{title}</D.Description>
          )}
        </div>
        {children}
        <D.Close
          aria-label="Close"
          className="absolute top-4 right-4 grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink"
        >
          <X className="size-4.5" />
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}
