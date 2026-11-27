"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type DraftPhoto = { id: string; url: string };
type Pending = { key: string; name: string };

/**
 * Upload, order and remove listing photos. Each file goes to /api/uploads/listing-image
 * as soon as it's picked (one at a time, so a slow phone connection stays usable).
 * The first photo is the cover.
 */
export function PhotoManager({
  photos,
  onChange,
  maxPhotos,
  maxBytes,
  error,
}: {
  photos: DraftPhoto[];
  onChange: (next: DraftPhoto[] | ((prev: DraftPhoto[]) => DraftPhoto[])) => void;
  maxPhotos: number;
  maxBytes: number;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const maxMb = Math.floor(maxBytes / 1024 / 1024);
  const room = maxPhotos - photos.length - pending.length;

  async function uploadAll(files: File[]) {
    setUploadError(null);
    const accepted = files.slice(0, Math.max(0, room));
    if (files.length > accepted.length) setUploadError(`You can add up to ${maxPhotos} photos.`);
    const queue = accepted.map((f, i) => ({ file: f, key: `${Date.now()}-${i}` }));
    setPending((p) => [...p, ...queue.map((q) => ({ key: q.key, name: q.file.name }))]);
    for (const { file, key } of queue) {
      try {
        if (file.size > maxBytes) throw new Error(`“${file.name}” is over ${maxMb} MB.`);
        const body = new FormData();
        body.set("image", file);
        const res = await fetch("/api/uploads/listing-image", { method: "POST", body });
        const json = (await res.json()) as
          | { ok: true; data: { id: string; url: string } }
          | { ok: false; error: { message: string } };
        if (!json.ok) throw new Error(json.error.message);
        onChange((prev) => [...prev, { id: json.data.id, url: json.data.url }]);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : "Upload failed. Try again.");
      } finally {
        setPending((p) => p.filter((x) => x.key !== key));
      }
    }
  }

  const move = (from: number, to: number) =>
    onChange((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Photos">
        {photos.map((p, i) => (
          <li key={p.id} className="group relative">
            <div className="relative aspect-[3/4] overflow-hidden rounded-card bg-paper-2">
              <Image
                src={p.url}
                alt={`Photo ${i + 1}`}
                fill
                unoptimized
                className="object-cover"
                sizes="200px"
              />
            </div>
            {i === 0 && (
              <span className="absolute top-2 left-2 rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper">
                Cover
              </span>
            )}
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <div className="flex gap-1">
                <IconButton
                  label={`Move photo ${i + 1} earlier`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowLeft />
                </IconButton>
                <IconButton
                  label={`Move photo ${i + 1} later`}
                  disabled={i === photos.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowRight />
                </IconButton>
              </div>
              <IconButton
                label={`Remove photo ${i + 1}`}
                onClick={() => onChange((prev) => prev.filter((x) => x.id !== p.id))}
              >
                <X />
              </IconButton>
            </div>
          </li>
        ))}
        {pending.map((p) => (
          <li key={p.key} aria-live="polite">
            <div className="grid aspect-[3/4] place-items-center rounded-card border border-dashed border-line-strong bg-paper-2 text-ink-2">
              <span className="flex flex-col items-center gap-2 text-xs">
                <Loader2 className="size-5 animate-spin" aria-hidden />
                Uploading…
              </span>
            </div>
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={cn(
                "flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line-strong bg-card px-3 text-center text-sm text-ink-2 transition-colors hover:border-ink-3 hover:text-ink",
                error && "border-brick",
              )}
            >
              <ImagePlus className="size-6" strokeWidth={1.5} aria-hidden />
              {photos.length ? "Add more" : "Add photos"}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        multiple
        // Listing JPEG/PNG/WebP makes iPhones convert HEIC photos to JPEG on upload.
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void uploadAll(files);
        }}
      />
      <p className="mt-3 text-[0.8125rem] text-ink-2">
        Up to {maxPhotos} photos, {maxMb} MB each. Show the cover, the spine and any wear. We remove
        location data from every photo.
      </p>
      {(uploadError || error) && (
        <p role="alert" className="mt-2 text-[0.8125rem] text-brick">
          {uploadError ?? error}
        </p>
      )}
    </div>
  );
}

function IconButton({
  label,
  children,
  ...props
}: { label: string } & React.ComponentProps<"button">) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      className="size-9 [&_svg]:size-4"
      {...props}
    >
      {children}
    </Button>
  );
}
