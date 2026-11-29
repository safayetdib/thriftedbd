import { describe, expect, it } from "vitest";
import { formatRange, parseRange } from "./filters";

describe("parseRange", () => {
  it("reads both ends", () => {
    expect(parseRange("40-46")).toEqual({ min: 40, max: 46 });
  });

  it("allows an open end", () => {
    expect(parseRange("40-")).toEqual({ min: 40 });
    expect(parseRange("-46")).toEqual({ max: 46 });
  });

  it("accepts decimals", () => {
    expect(parseRange("27.5-30")).toEqual({ min: 27.5, max: 30 });
  });

  it("ignores empty or garbage values", () => {
    expect(parseRange(undefined)).toBeUndefined();
    expect(parseRange("")).toBeUndefined();
    expect(parseRange("-")).toBeUndefined();
    expect(parseRange("abc")).toBeUndefined();
  });

  it("swaps a reversed range", () => {
    expect(parseRange("46-40")).toEqual({ min: 40, max: 46 });
  });
});

describe("formatRange", () => {
  it("round-trips with parseRange", () => {
    expect(formatRange("40", "46")).toBe("40-46");
    expect(formatRange("40", "")).toBe("40-");
    expect(formatRange("", "46")).toBe("-46");
  });

  it("returns empty when both ends are blank", () => {
    expect(formatRange("", "")).toBe("");
  });
});
