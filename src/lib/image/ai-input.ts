/**
 * Shrinks product photos for the AI draft request: ~768px JPEGs keep each image
 * at the model's cheapest token cost while staying sharp enough to spot defects.
 * Works for freshly picked files and already-uploaded R2 images (CORS-enabled).
 */
import { MAX_DRAFT_IMAGES } from "@/lib/validations/ai.schema";
import { fitWithinEdge } from "./webp";

const AI_EDGE = 768;
const AI_QUALITY = 0.8;

export type AiImage = { mimeType: "image/jpeg"; data: string };

async function loadBitmap(source: File | string) {
  if (typeof source !== "string") return createImageBitmap(source);
  const res = await fetch(source, { mode: "cors", cache: "reload" });
  if (!res.ok) throw new Error(`Couldn't load a photo (${res.status})`);
  return createImageBitmap(await res.blob());
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function toAiImage(source: File | string): Promise<AiImage> {
  const bitmap = await loadBitmap(source);
  try {
    const out = fitWithinEdge(bitmap.width, bitmap.height, AI_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = out.width;
    canvas.height = out.height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Photo conversion failed"))),
        "image/jpeg",
        AI_QUALITY,
      ),
    );
    return { mimeType: "image/jpeg", data: await blobToBase64(blob) };
  } finally {
    bitmap.close();
  }
}

/** First photos in display order (cover first), capped at the request limit. */
export function imagesForAi(sources: (File | string)[]) {
  return Promise.all(sources.slice(0, MAX_DRAFT_IMAGES).map(toAiImage));
}
