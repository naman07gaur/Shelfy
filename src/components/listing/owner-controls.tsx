"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { setListingStatusAction } from "@/server/actions/listings";

export function OwnerControls({ id, status }: { id: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const editable = status === "AVAILABLE" || status === "PAUSED";

  const run = (action: "pause" | "resume" | "remove", done: string) =>
    startTransition(async () => {
      const r = await setListingStatusAction(id, action);
      if (r && !r.ok) toast.error(r.error.message);
      else toast.success(done);
    });

  if (!editable) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="quiet" size="sm">
        <Link href={`/books/${id}/edit` as Route}>
          <Pencil /> Edit
        </Link>
      </Button>
      {status === "AVAILABLE" ? (
        <Button
          variant="quiet"
          size="sm"
          disabled={pending}
          onClick={() => run("pause", "Listing paused")}
        >
          <Pause /> Pause
        </Button>
      ) : (
        <Button
          variant="quiet"
          size="sm"
          disabled={pending}
          onClick={() => run("resume", "Listing is live again")}
        >
          <Play /> Resume
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="destructive" size="sm" disabled={pending}>
            <Trash2 /> Remove
          </Button>
        </DialogTrigger>
        <DialogContent
          title="Remove this listing?"
          description="It leaves your shelf and nobody can request it. To hide it for a while instead, pause it."
        >
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">Keep it</Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                run("remove", "Listing removed");
              }}
            >
              {pending ? "Removing…" : "Remove listing"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
