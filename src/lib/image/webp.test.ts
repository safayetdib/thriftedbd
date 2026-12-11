import { describe, expect, it, vi } from "vitest";
import {
  centerCrop,
  DEFAULT_EDITS,
  encodeWithinLimit,
  fitWithinEdge,
  isHeicFile,
  outputFrame,
  rotatedBounds,
} from "./webp";

describe("fitWithinEdge", () => {
  it("scales the longest edge down to the cap, keeping aspect ratio", () => {
    expect(fitWithinEdge(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithinEdge(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("never upscales a smaller image", () => {
    expect(fitWithinEdge(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("rounds to whole pixels and never returns zero", () => {
    expect(fitWithinEdge(5000, 3, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

describe("rotatedBounds", () => {
  it("swaps dimensions for quarter turns", () => {
    expect(rotatedBounds(400, 300, 90)).toEqual({ width: 300, height: 400 });
    expect(rotatedBounds(400, 300, -90)).toEqual({ width: 300, height: 400 });
    expect(rotatedBounds(400, 300, 180)).toEqual({ width: 400, height: 300 });
  });

  it("grows the box for an angled rotation", () => {
    const { width, height } = rotatedBounds(100, 100, 45);
    // 100·cos45 + 100·sin45 = 141.42…
    expect(width).toBe(141);
    expect(height).toBe(141);
  });
});

describe("encodeWithinLimit", () => {
  const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/webp" });

  it("keeps the requested quality when the result already fits", async () => {
    const encode = vi.fn(async () => blobOf(100));
    const result = await encodeWithinLimit(encode, 0.82, 500);
    expect(result).toMatchObject({ quality: 0.82 });
    expect(result?.blob.size).toBe(100);
    expect(encode).toHaveBeenCalledTimes(1);
  });

  it("steps quality down until the blob fits the limit", async () => {
    // Size shrinks with quality: 0.82 → 820, 0.72 → 720, 0.62 → 620, 0.52 → 520, 0.42 → 420.
    const encode = vi.fn(async (q: number) => blobOf(Math.round(q * 1000)));
    const result = await encodeWithinLimit(encode, 0.82, 500);
    expect(result?.quality).toBeCloseTo(0.42);
    expect(result?.blob.size).toBeLessThanOrEqual(500);
  });

  it("returns null when even the minimum quality is too big", async () => {
    const encode = vi.fn(async () => blobOf(10_000));
    expect(await encodeWithinLimit(encode, 0.82, 500)).toBeNull();
  });
});

describe("isHeicFile", () => {
  it("detects iPhone photos by MIME type or extension", () => {
    expect(isHeicFile({ name: "IMG_0001.HEIC", type: "image/heic" })).toBe(true);
    expect(isHeicFile({ name: "IMG_0001.heif", type: "image/heif" })).toBe(true);
    // Chrome often reports an empty type for HEIC.
    expect(isHeicFile({ name: "IMG_0001.HEIC", type: "" })).toBe(true);
  });

  it("ignores normal images", () => {
    expect(isHeicFile({ name: "photo.jpg", type: "image/jpeg" })).toBe(false);
    expect(isHeicFile({ name: "photo.webp", type: "image/webp" })).toBe(false);
  });
});

describe("centerCrop", () => {
  it("takes the largest centred square from a landscape photo", () => {
    expect(centerCrop(4000, 3000, 1)).toEqual({ x: 500, y: 0, width: 3000, height: 3000 });
  });

  it("takes the largest centred square from a portrait photo", () => {
    expect(centerCrop(3000, 4000, 1)).toEqual({ x: 0, y: 500, width: 3000, height: 3000 });
  });

  it("supports other aspect ratios", () => {
    expect(centerCrop(4000, 4000, 3 / 4)).toEqual({ x: 500, y: 0, width: 3000, height: 4000 });
  });
});

describe("outputFrame", () => {
  it("keeps the whole photo when no crop is set (uploads are never auto-cropped)", () => {
    expect(outputFrame({ width: 4000, height: 3000 }, DEFAULT_EDITS)).toEqual({
      crop: { x: 0, y: 0, width: 4000, height: 3000 },
      out: { width: 1200, height: 900 },
    });
  });

  it("keeps a portrait photo portrait", () => {
    expect(outputFrame({ width: 3000, height: 4000 }, DEFAULT_EDITS).out).toEqual({
      width: 900,
      height: 1200,
    });
  });

  it("uses the admin's crop when one is set", () => {
    const crop = { x: 500, y: 0, width: 3000, height: 3000 };
    expect(outputFrame({ width: 4000, height: 3000 }, { ...DEFAULT_EDITS, crop })).toEqual({
      crop,
      out: { width: 1200, height: 1200 },
    });
  });
});

describe("DEFAULT_EDITS", () => {
  it("has no crop, so a freshly added photo keeps its full frame", () => {
    expect(DEFAULT_EDITS.crop).toBeUndefined();
  });
});
