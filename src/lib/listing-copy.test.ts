import { describe, expect, it } from "vitest";
import {
  buildDescription,
  composeFacebookPost,
  composeInstagramPost,
  formatHashtags,
  PLEASE_NOTE,
} from "./listing-copy";

describe("buildDescription", () => {
  it("assembles the house format: intro, features, defects, note", () => {
    const text = buildDescription({
      intro: "A grey MSI backpack.",
      features: ["MSI branding", "Front zip pocket"],
      defects: ["Small scuff on the bottom left corner"],
    });
    expect(text).toBe(
      [
        "A grey MSI backpack.",
        "",
        "Features:\n✔ MSI branding\n✔ Front zip pocket",
        "",
        "Defects:\n- Small scuff on the bottom left corner",
        "",
        PLEASE_NOTE,
      ].join("\n"),
    );
  });

  it("says so when no defects were seen", () => {
    const text = buildDescription({ intro: "Jacket.", features: ["Hood"], defects: [] });
    expect(text).toContain("Defects:\n- No major visible defects noted.");
  });

  it("adds a measurements block when measurements are given", () => {
    const text = buildDescription({
      intro: "Jacket.",
      features: ["Hood"],
      defects: [],
      measurements: { chest: 44, length: 26 },
    });
    expect(text).toContain(
      "Jacket.\n\nMeasurements:\nChest: 44 inches\nLength: 26 inches\n\nFeatures:",
    );
  });
});

describe("formatHashtags", () => {
  it("lowercases tags into single words and dedupes", () => {
    expect(formatHashtags(["thrift bd", "#ThriftBD", "msi", "  "])).toBe("#thriftbd #msi");
  });
});

const listing = {
  title: "MSI Grey Backpack",
  price: 900,
  compareAtPrice: 1200,
  size: "One size",
  condition: "Good",
  deliveryFee: 150,
  url: "https://thriftedbd.com/products/msi-grey-backpack-abc",
  phone: "+880 1711-584126",
};

describe("composeFacebookPost", () => {
  it("adds price, size, condition, delivery, payment, contact and link to the AI body", () => {
    const post = composeFacebookPost({
      ...listing,
      body: "Gaming-ready backpack in great shape.",
      hashtags: ["thriftedbd", "msi"],
    });
    expect(post).toContain("Gaming-ready backpack in great shape.");
    expect(post).toContain("Price: ৳900 (regular ৳1,200)");
    expect(post).toContain("Size: One size");
    expect(post).toContain("Condition: Good");
    expect(post).toContain("Delivery: ৳150 all over Bangladesh");
    expect(post).toContain("50% advance + delivery charge");
    expect(post).toContain("+880 1711-584126");
    expect(post).toContain(listing.url);
    // Shop tags are always added; the AI only supplies item tags (duplicates dropped).
    expect(
      post.trimEnd().endsWith("#thriftedbd #thriftbd #preloved #thriftshopbd #dhakafashion #msi"),
    ).toBe(true);
  });

  it("skips lines with no value", () => {
    const post = composeFacebookPost({
      ...listing,
      compareAtPrice: undefined,
      size: "",
      url: undefined,
      body: "Body.",
      hashtags: [],
    });
    expect(post).toContain("Price: ৳900\n");
    expect(post).not.toContain("Size:");
    expect(post).not.toContain("🔗");
  });
});

describe("composeInstagramPost", () => {
  it("keeps it short and points to DM/WhatsApp", () => {
    const post = composeInstagramPost({
      ...listing,
      caption: "Grey MSI backpack, ready for school.",
      hashtags: ["thriftedbd"],
    });
    expect(post).toContain("Grey MSI backpack, ready for school.");
    expect(post).toContain("৳900");
    expect(post).toContain("DM or WhatsApp");
    expect(post).toContain("#thriftedbd");
  });
});
