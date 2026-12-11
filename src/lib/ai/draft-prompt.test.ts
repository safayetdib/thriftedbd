import { describe, expect, it } from "vitest";
import { draftJsonSchema, prepareDraft } from "./draft-prompt";

const categories = [
  { _id: "6a65511a596e9ae11680fe0d", label: "Bags" },
  { _id: "6a65511a596e9ae11680fe0e", label: "Men / Jackets" },
];
const colors = [{ _id: "6a6c833ad5e692f08bd842f8", label: "Black" }];

describe("prepareDraft", () => {
  it("shows the model short codes instead of database ids", () => {
    const draft = prepareDraft(categories, colors);
    expect(draft.prompt).toContain("C2 Men / Jackets");
    expect(draft.prompt).toContain("K1 Black");
    expect(draft.prompt).not.toContain("6a65511a");
    expect(draft.categories.map((c) => c._id)).toEqual(["C1", "C2"]);
  });

  it("decodes codes back to ids and blanks unknown ones", () => {
    const draft = prepareDraft(categories, colors);
    expect(draft.decodeCategory("C2")).toBe("6a65511a596e9ae11680fe0e");
    expect(draft.decodeCategory("C9")).toBe("");
    expect(draft.decodeColor("K1")).toBe("6a6c833ad5e692f08bd842f8");
    expect(draft.decodeColor("none")).toBe("");
  });

  it("adds the JSON key hint only when asked", () => {
    expect(prepareDraft(categories, colors).prompt).not.toContain("Reply with one JSON object");
    expect(prepareDraft(categories, colors, { jsonHint: true }).prompt).toContain(
      "Reply with one JSON object",
    );
  });
});

describe("new colour suggestion", () => {
  it("asks for a colour name when none of the shop's colours fits", () => {
    expect(prepareDraft(categories, colors).prompt).toContain("newColor");
  });

  it("includes newColor in the structured-output schema", () => {
    const schema = draftJsonSchema(categories, colors);
    expect(schema.properties.newColor).toEqual({ type: "string" });
    expect(schema.required).toContain("newColor");
  });
});
