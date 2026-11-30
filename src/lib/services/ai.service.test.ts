import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, buildDraftRequest, requestProductDraft } from "./ai.service";

const categories = [
  { _id: "cat-bags", label: "Bags" },
  { _id: "cat-jackets", label: "Men / Jackets" },
];
const colors = [
  { _id: "col-grey", label: "Heather Grey" },
  { _id: "col-black", label: "Black" },
];
const images = [
  { mimeType: "image/jpeg" as const, data: "AAAA" },
  { mimeType: "image/jpeg" as const, data: "BBBB" },
];

const draft = {
  title: "MSI Heather Grey Backpack with Red Zip Trim",
  brand: "MSI",
  categoryId: "cat-bags",
  colorId: "col-grey",
  condition: "Good",
  sizeLabel: "",
  intro: "A grey MSI backpack.",
  features: ["MSI branding"],
  defects: ["Light scuff on the bottom (photo 3)"],
  facebookBody: "Gamer-ready backpack!",
  instagramCaption: "Grey MSI backpack.",
  hashtags: ["thriftedbd", "msi"],
};

function geminiResponse(payload: unknown, init: ResponseInit = { status: 200 }) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    init,
  );
}

describe("buildDraftRequest", () => {
  it("labels each photo and constrains ids to the provided lists", () => {
    const body = buildDraftRequest({ images, categories, colors });
    const parts = body.contents[0].parts;

    expect(parts.filter((p) => "inline_data" in p)).toHaveLength(2);
    expect(parts).toContainEqual({ text: "Photo 1:" });
    expect(parts).toContainEqual({ text: "Photo 2:" });

    const schema = body.generationConfig.responseSchema.properties;
    expect(schema.categoryId.enum).toEqual(["cat-bags", "cat-jackets"]);
    // Gemini rejects "" in an enum, so "no colour" is a token mapped back to "".
    expect(schema.colorId.enum).toEqual(["none", "col-grey", "col-black"]);
    expect(schema.condition.enum).toEqual(["Excellent", "Good", "Fair"]);

    const prompt = parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    expect(prompt).toContain("cat-jackets = Men / Jackets");
    expect(prompt).toContain("col-grey = Heather Grey");
    expect(prompt.toLowerCase()).toContain("defect");
  });
});

describe("requestProductDraft", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("returns the parsed draft", async () => {
    fetchMock.mockResolvedValue(geminiResponse(draft));
    const result = await requestProductDraft({ images, categories, colors });
    expect(result).toEqual(draft);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("gemini-flash-latest:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
  });

  it("uses GEMINI_MODEL when set", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-custom");
    fetchMock.mockResolvedValue(geminiResponse(draft));
    await requestProductDraft({ images, categories, colors });
    expect(fetchMock.mock.calls[0][0]).toContain("/models/gemini-custom:generateContent");
  });

  it("blanks ids the model made up instead of trusting them", async () => {
    fetchMock.mockResolvedValue(
      geminiResponse({ ...draft, categoryId: "invented", colorId: "also-invented" }),
    );
    const result = await requestProductDraft({ images, categories, colors });
    expect(result.categoryId).toBe("");
    expect(result.colorId).toBe("");
  });

  it("throws not_configured without a key, without calling the API", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(requestProductDraft({ images, categories, colors })).rejects.toMatchObject({
      code: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps the "none" colour token back to no colour', async () => {
    fetchMock.mockResolvedValue(geminiResponse({ ...draft, colorId: "none" }));
    expect((await requestProductDraft({ images, categories, colors })).colorId).toBe("");
  });

  it("reports a bad key as not_configured but other 400s as upstream", async () => {
    const error400 = (message: string) =>
      new Response(JSON.stringify({ error: { message } }), { status: 400 });

    fetchMock.mockResolvedValueOnce(error400("API key not valid. Please pass a valid API key."));
    await expect(requestProductDraft({ images, categories, colors })).rejects.toMatchObject({
      code: "not_configured",
    });

    fetchMock.mockResolvedValueOnce(error400("response_schema is invalid"));
    await expect(requestProductDraft({ images, categories, colors })).rejects.toMatchObject({
      code: "upstream",
    });
  });

  it("falls back to the lighter model when the main one is overloaded", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(geminiResponse(draft));
    expect(await requestProductDraft({ images, categories, colors })).toEqual(draft);
    expect(fetchMock.mock.calls[1][0]).toContain("/models/gemini-flash-lite-latest:");
  });

  it("maps 429 to rate_limited once every model is limited", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 429 }));
    await expect(requestProductDraft({ images, categories, colors })).rejects.toMatchObject({
      code: "rate_limited",
    });
  });

  it("rejects output that doesn't match the template", async () => {
    fetchMock.mockResolvedValue(geminiResponse({ title: "only a title" }));
    const error = await requestProductDraft({ images, categories, colors }).catch((e) => e);
    expect(error).toBeInstanceOf(AiError);
    expect(error.code).toBe("bad_response");
  });
});
