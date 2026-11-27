import * as React from "react";
import { Container } from "./container";
import { Kicker } from "./section-heading";
import { cn } from "@/lib/cn";

/** Editorial long-form page shell (About, Guidelines, Terms, …). */
export function ProsePage({
  kicker,
  title,
  lede,
  notice,
  children,
}: {
  kicker: string;
  title: React.ReactNode;
  lede?: React.ReactNode;
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Container width="reading" className="pt-14 pb-24 lg:pt-20">
      <Kicker>{kicker}</Kicker>
      <h1 className="mt-4 type-h1 text-balance">{title}</h1>
      {lede && <p className="mt-4 type-lede">{lede}</p>}
      {notice && (
        <p className="mt-6 rounded-card bg-clay-tint px-4 py-3 text-sm text-ink">{notice}</p>
      )}
      <div className="mt-12 space-y-12">{children}</div>
    </Container>
  );
}

export function ProseSection({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("border-t border-line pt-8", className)}>
      <h2 className="type-h3">{title}</h2>
      <div className="mt-4 space-y-4 leading-relaxed text-ink-2 [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
