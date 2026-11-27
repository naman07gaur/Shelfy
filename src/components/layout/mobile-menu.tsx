"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MARKETING_NAV } from "@/lib/site";

/** Mobile nav sheet. Signed-in readers reach their account from the avatar menu instead. */
export function MobileMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="-mr-2 md:hidden">
          <Menu className="size-5!" />
        </Button>
      </DialogTrigger>
      <DialogContent variant="sheet" title="Menu">
        <nav aria-label="Mobile">
          <ul className="divide-y divide-line border-y border-line">
            {[
              ...MARKETING_NAV,
              ...(signedIn ? [] : [{ href: "/login" as const, label: "Log in" }]),
            ].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block py-4 font-serif text-xl"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {!signedIn && (
          <Button asChild size="lg" className="mt-6 w-full">
            <Link href="/signup" onClick={() => setOpen(false)}>
              Join Shelfy
            </Link>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
