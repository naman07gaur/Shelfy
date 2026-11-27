import Image from "next/image";
import { coverToneFor } from "@/lib/cover-tone";
import { cn } from "@/lib/cn";

type BookCoverProps = {
  title: string;
  author: string;
  /** Stable id used to pick the typographic cover colour. */
  seed: string;
  imageUrl?: string | null;
  /** Tiny inline placeholder shown while the photo loads. */
  blurDataUrl?: string | null;
  /** Responsive sizes hint for next/image. */
  sizes?: string;
  priority?: boolean;
  className?: string;
};

/**
 * A book at 2:3. Uses the owner's photo when present; otherwise a designed typographic cover
 * (never a grey box). Both get the spine strip so grids feel like a shelf.
 */
export function BookCover({
  title,
  author,
  seed,
  imageUrl,
  blurDataUrl,
  sizes,
  priority,
  className,
}: BookCoverProps) {
  const tone = coverToneFor(seed);
  const alt = `${title} by ${author}`;

  return (
    <div
      className={cn(
        "relative aspect-[2/3] w-full overflow-hidden rounded-t-cover rounded-b-[2px] shadow-cover",
        className,
      )}
      style={imageUrl ? undefined : { backgroundColor: tone.bg }}
    >
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={alt}
          fill
          sizes={sizes ?? "(min-width: 1040px) 220px, (min-width: 720px) 30vw, 45vw"}
          priority={priority}
          // Uploads are already resized WebP (see services/images.ts); skip the optimizer.
          unoptimized
          placeholder={blurDataUrl ? "blur" : "empty"}
          blurDataURL={blurDataUrl ?? undefined}
          className="object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className={cn(
            "[container-type:inline-size] flex h-full flex-col py-[14%] pr-[12%] pl-[18%]",
            tone.light ? "text-ink" : "text-white",
          )}
        >
          <span className="line-clamp-5 font-serif text-[clamp(0.8rem,13cqi,1.6rem)] leading-[1.08] text-balance">
            {title}
          </span>
          <span aria-hidden className="mt-[9cqi] block h-0.5 w-[18cqi] bg-current opacity-50" />
          <span className="mt-auto line-clamp-2 text-[clamp(0.5rem,5cqi,0.625rem)] font-semibold tracking-[0.14em] uppercase">
            {author}
          </span>
        </div>
      )}
      {/* spine */}
      <span
        aria-hidden
        className="bg-black/12 pointer-events-none absolute inset-y-0 left-0 w-[7%] border-r border-white/15"
      />
    </div>
  );
}
