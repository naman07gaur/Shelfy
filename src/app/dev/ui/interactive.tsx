"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BottomNav } from "@/components/layout/bottom-nav";

const CATS = ["All", "Fiction", "Self-help", "Programming", "Competitive Exams", "Poetry"];

export function GalleryInteractive() {
  const [cat, setCat] = useState("All");
  return (
    <section className="border-t border-line pt-8">
      <h2 className="mb-6 type-kicker">Interactive</h2>

      <div
        className="flex [scrollbar-width:none] gap-2 overflow-x-auto pb-1"
        role="group"
        aria-label="Categories"
      >
        {CATS.map((c) => (
          <Chip key={c} selected={cat === c} onClick={() => setCat(c)}>
            {c}
          </Chip>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="quiet">Open dialog</Button>
          </DialogTrigger>
          <DialogContent
            title="Cancel this exchange?"
            description="Your 300 held credits will be returned straight away."
          >
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Keep it</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button variant="destructive">Cancel exchange</Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="quiet">Open sheet</Button>
          </DialogTrigger>
          <DialogContent variant="sheet" title="Filters">
            <p className="text-sm text-ink-2">
              On phones this slides up from the bottom; on larger screens it’s a centred dialog.
            </p>
          </DialogContent>
        </Dialog>
        <Button
          variant="quiet"
          onClick={() =>
            toast("Added to your wishlist", {
              description: "We’ll tell you when a copy is listed nearby.",
            })
          }
        >
          Show toast
        </Button>
      </div>

      <Tabs defaultValue="active" className="mt-8 max-w-xl">
        <TabsList>
          <TabsTrigger value="active">Active</TabsTrigger>
          <TabsTrigger value="requests">Requests</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="active" className="pt-5 text-sm text-ink-2">
          Exchanges in progress appear here.
        </TabsContent>
        <TabsContent value="requests" className="pt-5 text-sm text-ink-2">
          Requests waiting for your reply.
        </TabsContent>
        <TabsContent value="history" className="pt-5 text-sm text-ink-2">
          Your completed exchanges.
        </TabsContent>
      </Tabs>

      <p className="mt-8 text-sm text-ink-2">
        Mobile bottom nav (fixed to the viewport below 768px; resize to see it).
      </p>
      <BottomNav
        items={[
          { href: "/dev/ui", label: "Discover", icon: "discover" },
          { href: "/", label: "Wishlist", icon: "wishlist" },
          { href: "/signup", label: "List a book", icon: "list" },
          { href: "/how-it-works", label: "Exchanges", icon: "exchanges" },
          { href: "/login", label: "Profile", icon: "profile" },
        ]}
      />
    </section>
  );
}
