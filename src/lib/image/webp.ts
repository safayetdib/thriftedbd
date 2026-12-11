/**
 * Browser-side image pipeline for admin uploads: decode → rotate → crop →
 * resize → WebP, stepping quality down until the file fits the upload cap.
 * Uploads stay WebP-only on the server; this just saves admins converting by hand.
 */

export type CropArea = { x: number; y: number; width: number; height: number };

export type ImageEdits = {
  /** Pixels in the rotated image's bounding box (react-easy-crop's croppedAreaPixels). */
  crop?: CropArea;
  /** Degrees, clockwise. */
  rotation: number;
  /** Cap on the longest output edge, in px. Never upscales. */
  maxEdge: number;
  /** Starting WebP quality, 0–1. Lowered automatically when the file is too big. */
  quality: number;
};

/**
 * What a freshly added photo gets: full frame (no crop), 1200px, 82% quality.
 * Photos are never auto-cropped - the admin crops in the editor if needed.
 */
export const DEFAULT_EDITS: ImageEdits = { rotation: 0, maxEdge: 1200, quality: 0.82 };

export const MIN_QUALITY = 0.4;
const QUALITY_STEP = 0.1;

export class ImageProcessingError extends Error {}

/** Largest centred crop of `aspect` (width/height) - what the editor shows at zoom 1. */
export function centerCrop(width: number, height: number, aspect: number): CropArea {
  const cropWidth = Math.min(width, Math.round(height * aspect));
  const cropHeight = Math.min(height, Math.round(cropWidth / aspect));
  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round((height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  };
}

export function fitWithinEdge(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Size of the box that holds a width×height image rotated by `degrees`. */
export function rotatedBounds(width: number, height: number, degrees: number) {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    width: Math.round(width * cos + height * sin),
    height: Math.round(width * sin + height * cos),
  };
}

/**
 * Encodes at `quality`, then steps down by 0.1 until the blob is ≤ `maxBytes`.
 * Returns null if it still doesn't fit at MIN_QUALITY.
 */
export async function encodeWithinLimit(
  encode: (quality: number) => Promise<Blob>,
  quality: number,
  maxBytes: number,
): Promise<{ blob: Blob; quality: number } | null> {
  // Rounded so float drift (0.82 - 0.4 = 0.41999…) can't skip the last step.
  for (let q = quality; q >= MIN_QUALITY - 1e-9; q = Math.round((q - QUALITY_STEP) * 100) / 100) {
    const blob = await encode(q);
    if (blob.size <= maxBytes) return { blob, quality: q };
  }
  return null;
}

export function isHeicFile(file: { name: string; type: string }) {
  return /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/**
 * iPhone photos are HEIC, which only Safari can decode. Converts them to a
 * high-quality JPEG (libheif via WebAssembly, loaded only when needed) so the
 * editor and WebP pipeline work in every browser. Other files pass through.
 */
export async function toBrowserReadable(file: File): Promise<File> {
  if (!isHeicFile(file)) return file;
  try {
    const { heicTo } = await import("heic-to/next");
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.95 });
    return new File([jpeg], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    throw new ImageProcessingError("is a HEIC photo that couldn't be converted");
  }
}

/** Decodes with EXIF orientation applied, so phone photos aren't sideways. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageProcessingError("isn't an image this browser can read");
  }
}

function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        // Browsers without a WebP encoder silently fall back to PNG.
        if (!blob || blob.type !== "image/webp") {
          reject(
            new ImageProcessingError(
              "This browser can't create WebP images - please use Chrome or Edge.",
            ),
          );
        } else {
          resolve(blob);
        }
      },
      "image/webp",
      quality,
    );
  });
}

/** Source area to draw and output size: the admin's crop, or the whole photo. */
export function outputFrame(bounds: { width: number; height: number }, edits: ImageEdits) {
  const crop = edits.crop ?? { x: 0, y: 0, ...bounds };
  return { crop, out: fitWithinEdge(crop.width, crop.height, edits.maxEdge) };
}

export type RenderedImage = { blob: Blob; quality: number; width: number; height: number };

export async function renderWebp(
  source: ImageBitmap,
  edits: ImageEdits,
  maxBytes: number,
): Promise<RenderedImage> {
  let rotated: CanvasImageSource = source;
  let bounds = { width: source.width, height: source.height };

  if (edits.rotation % 360 !== 0) {
    bounds = rotatedBounds(source.width, source.height, edits.rotation);
    const canvas = document.createElement("canvas");
    canvas.width = bounds.width;
    canvas.height = bounds.height;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(bounds.width / 2, bounds.height / 2);
    ctx.rotate((edits.rotation * Math.PI) / 180);
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    rotated = canvas;
  }

  const { crop, out } = outputFrame(bounds, edits);
  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  const ctx = canvas.getContext("2d")!;
  // White fill so corners exposed by straightening aren't transparent.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(rotated, crop.x, crop.y, crop.width, crop.height, 0, 0, out.width, out.height);

  const result = await encodeWithinLimit((q) => canvasToWebp(canvas, q), edits.quality, maxBytes);
  if (!result) {
    throw new ImageProcessingError(
      "is still too large at the lowest quality - try a smaller max size or a tighter crop",
    );
  }
  return { ...result, ...out };
}

export function toWebpFile(blob: Blob, originalName: string) {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  return new File([blob], `${base}.webp`, { type: "image/webp" });
}

export function formatKb(bytes: number) {
  return `${Math.round(bytes / 1024)} KB`;
}
