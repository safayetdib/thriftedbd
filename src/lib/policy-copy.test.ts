import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import bn from "../../messages/bn.json";
import en from "../../messages/en.json";

// The shop never takes returns or gives refunds, and never sells on full cash on
// delivery. Text that promises otherwise has slipped back in before.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const sources: Record<string, string> = {
  "messages/en.json": JSON.stringify(en),
  "messages/bn.json": JSON.stringify(bn),
  "public/llms.txt": read("public/llms.txt"),
  "scripts/dummy-data.ts": read("scripts/dummy-data.ts"),
  "home page": read("src/app/[locale]/(storefront)/page.tsx"),
};
const PROMISES = [
  /easy returns?/i,
  /return (it )?within/i,
  /within \d+ days of delivery/i,
  /refund is processed/i,
  /money.?back/i,
  /return and exchange policy/i,
  /delivered cash.on.delivery/i,
  /COD available/i,
  /সহজ রিটার্ন/,
  /দিনের মধ্যে রিটার্ন/,
];

describe("policy wording", () => {
  it.each(Object.keys(sources))("%s promises no returns, refunds or full COD", (name) => {
    expect(PROMISES.filter((p) => p.test(sources[name]!)).map(String)).toEqual([]);
  });

  it("says no returns and no refunds before buying: product page, checkout, policy page", () => {
    for (const text of [en.product.finalSale, en.checkout.finalSale, en.returns.policyBody]) {
      expect(text).toMatch(/return/i);
      expect(text).toMatch(/refund/i);
    }
    for (const text of [bn.product.finalSale, bn.checkout.finalSale, bn.returns.policyBody]) {
      expect(text).toMatch(/রিটার্ন/);
      expect(text).toMatch(/রিফান্ড/);
    }
  });
});
