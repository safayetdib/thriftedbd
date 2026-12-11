import { describe, expect, it } from "vitest";
import { MIN_FREE_BOX, resizeFreeBox } from "./free-crop";

const start = { width: 200, height: 100 };
const bounds = { width: 400, height: 300 };

describe("resizeFreeBox", () => {
  // The box stays centred, so moving one edge grows it on both sides.
  it("widens from the right edge by twice the drag", () => {
    expect(resizeFreeBox(start, "e", 10, 50, bounds)).toEqual({ width: 220, height: 100 });
  });

  it("narrows when the left edge moves right", () => {
    expect(resizeFreeBox(start, "w", 10, 0, bounds)).toEqual({ width: 180, height: 100 });
  });

  it("changes only the height from the top or bottom edge", () => {
    expect(resizeFreeBox(start, "s", 30, 20, bounds)).toEqual({ width: 200, height: 140 });
    expect(resizeFreeBox(start, "n", 0, 20, bounds)).toEqual({ width: 200, height: 60 });
  });

  it("changes both sides from a corner, to any shape", () => {
    expect(resizeFreeBox(start, "se", 50, 25, bounds)).toEqual({ width: 300, height: 150 });
    expect(resizeFreeBox(start, "nw", 20, -40, bounds)).toEqual({ width: 160, height: 180 });
  });

  it("never grows past the photo", () => {
    expect(resizeFreeBox(start, "se", 500, 500, bounds)).toEqual(bounds);
  });

  it("never shrinks below the minimum size", () => {
    expect(resizeFreeBox(start, "nw", 500, 500, bounds)).toEqual({
      width: MIN_FREE_BOX,
      height: MIN_FREE_BOX,
    });
  });

  it("returns whole pixels", () => {
    expect(resizeFreeBox(start, "e", 0.3, 0, bounds)).toEqual({ width: 201, height: 100 });
  });
});
