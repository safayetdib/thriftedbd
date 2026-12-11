import { describe, expect, it } from "vitest";
import { defaultOwnerId } from "./default-owner";

const owners = [
  { _id: "o-ayan", name: "Ayan" },
  { _id: "o-shaikh", name: "Shaikh" },
];

describe("defaultOwnerId", () => {
  it("picks Shaikh even when another owner sorts first", () => {
    expect(defaultOwnerId(owners)).toBe("o-shaikh");
  });

  it("matches regardless of letter case and spacing", () => {
    expect(
      defaultOwnerId([
        { _id: "a", name: "Ayan" },
        { _id: "s", name: " shaikh " },
      ]),
    ).toBe("s");
  });

  it("matches a fuller name starting with Shaikh", () => {
    expect(
      defaultOwnerId([
        { _id: "a", name: "Ayan" },
        { _id: "s", name: "Shaikh Rahman" },
      ]),
    ).toBe("s");
  });

  it("falls back to the first owner when there is no Shaikh", () => {
    expect(defaultOwnerId([{ _id: "a", name: "Ayan" }])).toBe("a");
  });

  it("returns an empty string when there are no owners", () => {
    expect(defaultOwnerId([])).toBe("");
  });
});
