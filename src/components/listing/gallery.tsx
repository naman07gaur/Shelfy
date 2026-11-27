"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";

type Photo = {
  id: string;
  large: string;
  medium: string;
  thumb: string;
  width: number;
  height: number;
  blurDataUrl: string;
};

/** Main photo plus thumbnails. Photos are pre-sized WebP, so no optimizer. */
export function Gallery({ photos, alt }: { photos: Photo[]; alt: string }) {
  const [index, setIndex] = useState(0);
  const current = photos[index] ?? photos[0]!;
  return (
    <div>
      <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-paper-2">
        <Image
          key={current.id}
          src={current.large}
          alt={`${alt}, photo ${index + 1} of ${photos.length}`}
          fill
          unoptimized
          priority={index === 0}
          placeholder="blur"
          blurDataURL={current.blurDataUrl}
          className="object-contain"
        />
      </div>
      {photos.length > 1 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="More photos">
          {photos.map((p, i) => (
            <li key={p.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                className={cn(
                  "relative block size-16 overflow-hidden rounded-md border-2 transition-colors",
                  i === index ? "border-ink" : "border-transparent hover:border-line-strong",
                )}
              >
                <Image
                  src={p.thumb}
                  alt=""
                  fill
                  unoptimized
                  className="object-cover"
                  sizes="64px"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
