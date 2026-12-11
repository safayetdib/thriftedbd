import { findOrCreateColorByName } from "@/lib/services/color.service";
import { clearTestDB, connectTestDB, disconnectTestDB } from "@/lib/test/mongo";
import Color from "@/models/Color";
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

describe("findOrCreateColorByName", () => {
  it("creates the colour when the shop doesn't have it", async () => {
    const color = await findOrCreateColorByName("Olive Green");
    expect(color?.name.en).toBe("Olive Green");
    expect(await Color.countDocuments()).toBe(1);
  });

  it("reuses an existing colour regardless of letter case", async () => {
    const black = await Color.create({ name: { en: "Black" } });
    const color = await findOrCreateColorByName("  black ");
    expect(String(color?._id)).toBe(String(black._id));
    expect(await Color.countDocuments()).toBe(1);
  });

  it("switches a deactivated match back on instead of duplicating it", async () => {
    const navy = await Color.create({ name: { en: "Navy" }, isActive: false });
    const color = await findOrCreateColorByName("Navy");
    expect(String(color?._id)).toBe(String(navy._id));
    expect(color?.isActive).toBe(true);
  });

  it("treats regex characters in the name literally", async () => {
    await Color.create({ name: { en: "Blue" } });
    const color = await findOrCreateColorByName("B.ue");
    expect(color?.name.en).toBe("B.ue");
    expect(await Color.countDocuments()).toBe(2);
  });

  it("returns null for a blank name", async () => {
    expect(await findOrCreateColorByName("   ")).toBeNull();
    expect(await Color.countDocuments()).toBe(0);
  });
});
