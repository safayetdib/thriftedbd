import { describe, expect, it } from "vitest";
import { folderNameFor, photoFileName } from "./export";

describe("folderNameFor", () => {
  it("keeps a readable product title", () => {
    expect(folderNameFor("Blue Mesh Front-Facing Pet Carrier")).toBe(
      "Blue Mesh Front-Facing Pet Carrier",
    );
  });

  it("strips characters that macOS/Windows don't allow in folder names", () => {
    expect(folderNameFor("Levi's 501 / Size: 32\" <W>?")).toBe("Levi's 501 Size 32 W");
  });

  it("collapses whitespace and trims trailing dots", () => {
    expect(folderNameFor("  Nike   Hoodie... ")).toBe("Nike Hoodie");
  });

  it("falls back when nothing usable is left", () => {
    expect(folderNameFor("///")).toBe("product");
  });

  it("caps very long titles", () => {
    expect(folderNameFor("a".repeat(200))).toHaveLength(80);
  });
});

describe("photoFileName", () => {
  it("numbers photos in display order with zero padding", () => {
    expect(photoFileName("Nike Hoodie", 0)).toBe("Nike Hoodie 01.jpg");
    expect(photoFileName("Nike Hoodie", 11)).toBe("Nike Hoodie 12.jpg");
  });
});
