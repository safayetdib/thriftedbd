import { getActiveProducts, getFilterFacets } from "@/lib/services/product.service";
import { makeProduct, oid } from "@/lib/test/fixtures";
import { clearTestDB, connectTestDB, disconnectTestDB } from "@/lib/test/mongo";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

beforeAll(async () => {
  await connectTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

beforeEach(async () => {
  await clearTestDB();
});

const measured = (m: Record<string, number>) => ({ type: "measurement", measurements: m });

describe("getFilterFacets", () => {
  it("only offers options that products in scope actually have, with counts", async () => {
    const jackets = oid();
    const blue = oid();
    const black = oid();
    await makeProduct({ categoryId: jackets, price: 800, colorId: blue, condition: "Good" });
    await makeProduct({ categoryId: jackets, price: 1500, colorId: blue, condition: "Good" });
    await makeProduct({
      categoryId: jackets,
      price: 1200,
      colorId: black,
      condition: "Excellent",
      size: { type: "custom", custom: "Free size" },
    });
    await makeProduct({
      categoryId: jackets,
      price: 1000,
      colorId: black,
      condition: "Good",
      size: measured({ chest: 44, length: 26 }),
    });
    await makeProduct({ categoryId: jackets, size: measured({ chest: 40, length: 28 }) });
    // Out of scope: another category, and an archived item in this one.
    await makeProduct({
      categoryId: oid(),
      condition: "Fair",
      size: { type: "standard", standard: "XS" },
    });
    await makeProduct({ categoryId: jackets, status: "ARCHIVED", condition: "Fair" });

    const facets = await getFilterFacets({ categoryId: String(jackets) });

    expect(facets.price).toEqual({ min: 800, max: 1500 });
    expect(facets.sizes).toEqual([
      { value: "M", count: 2 },
      { value: "Free size", count: 1 },
    ]);
    expect(facets.measurements).toEqual([
      { key: "chest", min: 40, max: 44 },
      { key: "length", min: 26, max: 28 },
    ]);
    // Canonical order, no "Fair" (only out-of-scope/archived items have it).
    expect(facets.conditions).toEqual([
      { value: "Excellent", count: 2 },
      { value: "Good", count: 3 },
    ]);
    expect(facets.colors).toEqual(
      expect.arrayContaining([
        { value: String(blue), count: 2 },
        { value: String(black), count: 2 },
      ]),
    );
  });

  it("orders standard sizes canonically before custom labels", async () => {
    for (const standard of ["XL", "S", "M"]) {
      await makeProduct({ size: { type: "standard", standard } });
    }
    await makeProduct({ size: { type: "custom", custom: "Free size" } });

    const { sizes } = await getFilterFacets({});
    expect(sizes.map((s) => s.value)).toEqual(["S", "M", "XL", "Free size"]);
  });

  it("returns empty facets when nothing is in scope", async () => {
    const facets = await getFilterFacets({ categoryId: String(oid()) });
    expect(facets).toEqual({
      price: null,
      sizes: [],
      measurements: [],
      conditions: [],
      colors: [],
    });
  });
});

describe("getActiveProducts measurement filters", () => {
  it("filters measured items by range, either end optional", async () => {
    const small = await makeProduct({ size: measured({ chest: 40 }) });
    const large = await makeProduct({ size: measured({ chest: 46 }) });
    await makeProduct(); // standard M - has no chest, never matches

    const between = await getActiveProducts({ measurements: { chest: { min: 42, max: 48 } } });
    expect(between.items.map((p) => String(p._id))).toEqual([String(large._id)]);

    const upTo = await getActiveProducts({ measurements: { chest: { max: 42 } } });
    expect(upTo.items.map((p) => String(p._id))).toEqual([String(small._id)]);
  });
});
