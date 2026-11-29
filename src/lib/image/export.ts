/**
 * Exports a product's photos as JPGs for Facebook/Instagram, which don't take
 * WebP. Conversion happens in the browser (R2 serves the images with CORS for
 * the admin origin). Photos go into a folder named after the product: written
 * straight to disk where the browser allows it (Chrome/Edge), otherwise as a zip.
 */
import { zipSync } from "fflate";

const JPEG_QUALITY = 0.92;
const MAX_FOLDER_NAME = 80;

// Minimal File System Access API typings - not in TS's DOM lib yet.
type WritableDirectory = {
  getDirectoryHandle(name: string, options: { create: true }): Promise<WritableDirectory>;
  getFileHandle(
    name: string,
    options: { create: true },
  ): Promise<{
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
};
type DirectoryPicker = (options: { id: string; mode: "readwrite" }) => Promise<WritableDirectory>;

/** A folder name that's safe on macOS and Windows, built from the product title. */
export function folderNameFor(title: string) {
  const name = title
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, MAX_FOLDER_NAME)
    .replace(/[.\s]+$/, "")
    .trim();
  return name || "product";
}

export function photoFileName(folder: string, index: number) {
  return `${folder} ${String(index + 1).padStart(2, "0")}.jpg`;
}

async function toJpeg(url: string): Promise<Blob> {
  // "reload" skips a copy the <img> tags cached without CORS headers.
  const res = await fetch(url, { mode: "cors", cache: "reload" });
  if (!res.ok) throw new Error(`Couldn't download a photo (${res.status})`);
  const bitmap = await createImageBitmap(await res.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!;
    // JPG has no transparency - flatten onto white instead of black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("JPG conversion failed"))),
        "image/jpeg",
        JPEG_QUALITY,
      ),
    );
  } finally {
    bitmap.close();
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type ExportResult = { mode: "folder" | "zip"; folder: string; count: number } | null;

/**
 * Must be called from a click handler: the folder picker needs the user gesture,
 * so it's opened before any network work. Returns null if the admin cancels.
 */
export async function exportProductPhotos(title: string, urls: string[]): Promise<ExportResult> {
  const folder = folderNameFor(title);
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;

  let parent: WritableDirectory | null = null;
  if (picker) {
    try {
      // `id` makes the picker reopen in the last folder chosen.
      parent = await picker({ id: "product-photos", mode: "readwrite" });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return null;
      parent = null; // Blocked (e.g. iframe/permissions) - fall back to a zip.
    }
  }

  const jpegs = await Promise.all(urls.map(toJpeg));

  if (parent) {
    const dir = await parent.getDirectoryHandle(folder, { create: true });
    for (const [i, blob] of jpegs.entries()) {
      const handle = await dir.getFileHandle(photoFileName(folder, i), { create: true });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
    }
    return { mode: "folder", folder, count: jpegs.length };
  }

  const files: Record<string, Uint8Array> = {};
  for (const [i, blob] of jpegs.entries()) {
    files[photoFileName(folder, i)] = new Uint8Array(await blob.arrayBuffer());
  }
  // JPGs are already compressed - store them (level 0) to keep zipping instant.
  const zip = zipSync({ [folder]: files }, { level: 0 });
  downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${folder}.zip`);
  return { mode: "zip", folder, count: jpegs.length };
}
