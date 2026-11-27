import Image from "next/image";
import { coverToneFor } from "@/lib/cover-tone";
import { initials } from "@/lib/format";
import { cn } from "@/lib/cn";

/** Uploaded photo, or initials on a cover tone derived from the handle. */
export function Avatar({
  name,
  seed,
  src,
  size = 40,
  className,
}: {
  name: string;
  seed: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const tone = coverToneFor(seed);
  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-medium select-none",
        tone.light ? "text-ink" : "text-white",
        className,
      )}
      style={{
        width: size,
        height: size,
        backgroundColor: tone.bg,
        fontSize: Math.round(size * 0.38),
      }}
    >
      {src ? (
        // Avatars are already resized WebP; skip the optimizer.
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
    </span>
  );
}
