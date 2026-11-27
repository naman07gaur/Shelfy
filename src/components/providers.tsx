"use client";

import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";

/** App-wide client providers. reducedMotion="user" honours prefers-reduced-motion everywhere. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      {children}
      <Toaster
        position="bottom-center"
        offset={24}
        mobileOffset={{ bottom: 88 }}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast:
              "flex w-[min(420px,calc(100vw-32px))] items-start gap-3 rounded-xl bg-ink px-4.5 py-3.5 text-sm text-paper shadow-lift",
            title: "font-medium",
            description: "text-paper/70",
            icon: "mt-0.5 text-clay",
            actionButton: "ml-auto shrink-0 font-semibold text-clay",
          },
        }}
      />
    </MotionConfig>
  );
}
