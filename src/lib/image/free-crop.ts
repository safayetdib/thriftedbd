/**
 * Freeform crop box for the image editor. react-easy-crop keeps its crop box
 * centred and takes a controlled `cropSize`, so a handle drag of `dx` grows the
 * box by `2 * dx`. Sizes are in on-screen pixels.
 */

export type BoxSize = { width: number; height: number };
export type FreeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const FREE_HANDLES: FreeHandle[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
export const MIN_FREE_BOX = 40;

const clamp = (value: number, max: number) =>
  Math.round(Math.min(Math.max(value, MIN_FREE_BOX), Math.max(max, MIN_FREE_BOX)));

export function resizeFreeBox(
  start: BoxSize,
  handle: FreeHandle,
  dx: number,
  dy: number,
  bounds: BoxSize,
): BoxSize {
  const growX = handle.includes("e") ? 2 * dx : handle.includes("w") ? -2 * dx : 0;
  const growY = handle.includes("s") ? 2 * dy : handle.includes("n") ? -2 * dy : 0;
  return {
    width: clamp(start.width + growX, bounds.width),
    height: clamp(start.height + growY, bounds.height),
  };
}
