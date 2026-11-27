import "server-only";
import sharp from "sharp";
import { AVATAR_RULES, LISTING_IMAGE_RULES } from "@/config/security";
import { ServiceError } from "./errors";

/**
 * Image intake. For every upload:
 * - the format is sniffed from the bytes (the browser's MIME type is ignored),
 * - EXIF/GPS and all other metadata are dropped (sharp strips metadata unless asked to keep it),
 * - orientation is applied first so phone photos aren't sideways.
 */

async function sniff(
  input: Buffer,
  maxBytes: number,
  accepted: readonly string[],
  maxPixels: number,
) {
  if (input.byteLength === 0) throw new ServiceError("VALIDATION", "That file is empty.");
  if (input.byteLength > maxBytes)
    throw new ServiceError(
      "VALIDATION",
      `Use an image under ${Math.floor(maxBytes / 1024 / 1024)} MB.`,
    );
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: maxPixels }).metadata()).format;
  } catch {
    throw new ServiceError("VALIDATION", "We couldn’t read that image. Try a JPEG, PNG or WebP.");
  }
  if (!format || !accepted.includes(format))
    throw new ServiceError("VALIDATION", "Use a JPEG, PNG or WebP image.");
}

export async function processAvatar(input: Buffer): Promise<Buffer> {
  await sniff(
    input,
    AVATAR_RULES.maxBytes,
    AVATAR_RULES.acceptedFormats,
    AVATAR_RULES.maxInputPixels,
  );
  try {
    return await sharp(input, { limitInputPixels: AVATAR_RULES.maxInputPixels, animated: false })
      .rotate()
      .resize(AVATAR_RULES.size, AVATAR_RULES.size, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new ServiceError("VALIDATION", "We couldn’t process that image. Try another one.");
  }
}

export type ProcessedListingImage = {
  large: Buffer;
  medium: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  blurDataUrl: string;
};

/** Three WebP sizes (aspect ratio kept, never upscaled) plus a ~16px blur placeholder. */
export async function processListingImage(
  input: Buffer,
  maxBytes: number,
): Promise<ProcessedListingImage> {
  const R = LISTING_IMAGE_RULES;
  await sniff(input, maxBytes, R.acceptedFormats, R.maxInputPixels);
  try {
    // Decode + orient once, then derive every size from the oriented master.
    const master = await sharp(input, { limitInputPixels: R.maxInputPixels, animated: false })
      .rotate()
      .resize(R.sizes.large, R.sizes.large, { fit: "inside", withoutEnlargement: true })
      .toBuffer({ resolveWithObject: true });

    const size = (edge: number, quality: number) =>
      sharp(master.data)
        .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();

    const [large, medium, thumb, blur] = await Promise.all([
      sharp(master.data).webp({ quality: 82 }).toBuffer(),
      size(R.sizes.medium, 80),
      size(R.sizes.thumb, 76),
      sharp(master.data).resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer(),
    ]);
    return {
      large,
      medium,
      thumb,
      width: master.info.width,
      height: master.info.height,
      blurDataUrl: `data:image/webp;base64,${blur.toString("base64")}`,
    };
  } catch {
    throw new ServiceError("VALIDATION", "We couldn’t process that image. Try another one.");
  }
}
