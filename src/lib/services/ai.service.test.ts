import { buildGeminiRequest } from "@/lib/ai/gemini";
import type { ResolvedAiConfig } from "@/lib/services/ai-config.service";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, extractJson, listProviderModels, requestProductDraft } from "./ai.service";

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

// What the model returns: short codes (C1 = first category, K1 = first colour)…
const draft = {
  title: "MSI Heather Grey Backpack with Red Zip Trim",
  brand: "MSI",
  categoryId: "C1",
  colorId: "K1",
  newColor: "",
  condition: "Good",
  sizeLabel: "",
  intro: "A grey MSI backpack.",
  features: ["MSI branding"],
  defects: ["Light scuff on the bottom (photo 3)"],
  facebookBody: "Gamer-ready backpack!",
  instagramCaption: "Grey MSI backpack.",
  hashtags: ["thriftedbd", "msi"],
};

// …and what the service hands back: the real ids.
const decoded = { ...draft, categoryId: "cat-bags", colorId: "col-grey" };

const gemini: ResolvedAiConfig = {
  source: "admin",
  provider: "gemini",
  model: "gemini-flash-latest",
  fallbackModel: "gemini-flash-lite-latest",
  maxImages: 8,
  apiKey: "gem-key",
};
const claude: ResolvedAiConfig = {
  source: "admin",
  provider: "anthropic",
  model: "claude-haiku-5-5",
  maxImages: 8,
  apiKey: "sk-ant-test",
};
const groq: ResolvedAiConfig = {
  source: "admin",
  provider: "openai",
  baseUrl: "https://api.groq.com/openai/v1",
  model: "vision-model",
  maxImages: 1,
  apiKey: "gsk-test",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const geminiReply = (payload: unknown) =>
  json({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] });
const chatReply = (text: string) => json({ choices: [{ message: { content: text } }] });
const claudeReply = (payload: unknown, stop_reason = "end_turn") =>
  json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text: JSON.stringify(payload) }],
    stop_reason,
    usage: { input_tokens: 10, output_tokens: 10 },
  });

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const run = (config: ResolvedAiConfig) =>
  requestProductDraft({ images, categories, colors, config });

describe("buildGeminiRequest", () => {
  it("labels each photo and constrains ids to the provided lists", () => {
    const body = buildGeminiRequest({ prompt: "P", images, categories, colors });
    const parts = body.contents[0].parts;
    expect(parts.filter((p) => "inline_data" in p)).toHaveLength(2);
    expect(parts).toContainEqual({ text: "Photo 2:" });
    const schema = body.generationConfig.responseSchema.properties;
    expect(schema.categoryId.enum).toEqual(["cat-bags", "cat-jackets"]);
    // Gemini rejects "" in an enum, so "no colour" is a token mapped back to "".
    expect(schema.colorId.enum).toEqual(["none", "col-grey", "col-black"]);
    expect(schema.newColor).toEqual({ type: "STRING" });
  });
});

describe("requestProductDraft - Gemini", () => {
  it("returns the parsed draft and the model that answered", async () => {
    fetchMock.mockResolvedValue(geminiReply(draft));
    expect(await run(gemini)).toEqual({ ...decoded, model: "gemini-flash-latest" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/models/gemini-flash-latest:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("gem-key");
    // Short codes instead of database ids keep the prompt small.
    expect(init.body).toContain("C2 Men / Jackets");
    expect(init.body).not.toContain("cat-jackets");
    // Gemini enforces the schema, so no "reply in JSON" hint is needed.
    expect(init.body).not.toContain("Reply with one JSON object");
  });

  it("falls back to the second model when the first is overloaded", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(geminiReply(draft));
    expect((await run(gemini)).model).toBe("gemini-flash-lite-latest");
  });

  it("blanks codes the model made up and maps the no-colour token", async () => {
    fetchMock.mockResolvedValue(geminiReply({ ...draft, categoryId: "invented", colorId: "none" }));
    const result = await run(gemini);
    expect(result.categoryId).toBe("");
    expect(result.colorId).toBe("");
  });

  it("passes on a tidied new colour name when no shop colour fits", async () => {
    fetchMock.mockResolvedValue(
      geminiReply({ ...draft, colorId: "none", newColor: "  olive  green " }),
    );
    const result = await run(gemini);
    expect(result.colorId).toBe("");
    expect(result.newColor).toBe("Olive Green");
  });

  it("ignores a new colour name when a shop colour was picked", async () => {
    fetchMock.mockResolvedValue(geminiReply({ ...draft, colorId: "K2", newColor: "Jet" }));
    const result = await run(gemini);
    expect(result.colorId).toBe("col-black");
    expect(result.newColor).toBe("");
  });

  it("accepts replies without newColor", async () => {
    const { newColor: _omit, ...older } = draft;
    fetchMock.mockResolvedValue(geminiReply(older));
    expect((await run(gemini)).newColor).toBe("");
  });

  it("reports a bad key as not_configured without trying the fallback", async () => {
    fetchMock.mockResolvedValue(json({ error: { message: "API key not valid." } }, 400));
    await expect(run(gemini)).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps 429 to rate_limited once every model is limited", async () => {
    fetchMock.mockImplementation(async () => json({}, 429));
    await expect(run(gemini)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("rejects output that doesn't match the template", async () => {
    fetchMock.mockResolvedValue(geminiReply({ title: "only a title" }));
    const error = await run(gemini).catch((e) => e);
    expect(error).toBeInstanceOf(AiError);
    expect(error.code).toBe("bad_response");
  });
});

describe("requestProductDraft - Claude", () => {
  it("sends base64 images with a JSON schema and parses the reply", async () => {
    fetchMock.mockResolvedValue(claudeReply(draft));
    expect(await run(claude)).toEqual({ ...decoded, model: "claude-haiku-5-5" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/v1/messages");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.output_config.format.schema.properties.categoryId.enum).toEqual(["C1", "C2"]);
    const blocks = body.messages[0].content;
    expect(blocks.filter((b: { type: string }) => b.type === "image")).toHaveLength(2);
  });

  it("turns on server-side refusal fallbacks for models that support them", async () => {
    fetchMock.mockResolvedValue(claudeReply(draft));
    await run({ ...claude, model: "claude-opus-5-5" });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.fallbacks).toBe("default");
  });

  it("treats a refusal as a bad response", async () => {
    fetchMock.mockResolvedValue(claudeReply({}, "refusal"));
    await expect(run(claude)).rejects.toMatchObject({ code: "bad_response" });
  });

  it("maps 401 to not_configured", async () => {
    fetchMock.mockResolvedValue(
      json(
        { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
        401,
      ),
    );
    await expect(run(claude)).rejects.toMatchObject({ code: "not_configured" });
  });
});

describe("requestProductDraft - OpenAI-compatible (Groq, OpenRouter…)", () => {
  it("posts data-URL images with a bearer key, capped at the provider's photo limit", async () => {
    fetchMock.mockResolvedValue(chatReply(JSON.stringify(draft)));
    expect(await run(groq)).toEqual({ ...decoded, model: "vision-model" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer gsk-test");
    const body = JSON.parse(init.body);
    expect(body.response_format.type).toBe("json_schema");
    // Hosts may fall back to json_object mode, which needs the keys spelled out.
    expect(body.messages[0].content[0].text).toContain("Reply with one JSON object");
    const imageParts = body.messages[0].content.filter(
      (p: { type: string }) => p.type === "image_url",
    );
    // maxImages: 1 - only the cover is sent.
    expect(imageParts).toHaveLength(1);
    expect(imageParts[0].image_url.url).toBe("data:image/jpeg;base64,AAAA");
  });

  it("retries with json_object when the model can't do json_schema", async () => {
    fetchMock
      .mockResolvedValueOnce(
        json({ error: { message: "response_format json_schema is not supported" } }, 400),
      )
      .mockResolvedValueOnce(chatReply("```json\n" + JSON.stringify(draft) + "\n```"));
    expect((await run(groq)).title).toBe(draft.title);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).response_format).toEqual({
      type: "json_object",
    });
  });

  it("maps 401 to not_configured", async () => {
    fetchMock.mockResolvedValue(json({ error: { message: "Invalid API Key" } }, 401));
    await expect(run(groq)).rejects.toMatchObject({ code: "not_configured" });
  });
});

describe("extractJson", () => {
  it("unwraps code fences and surrounding prose", () => {
    expect(extractJson('Here you go:\n```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJson('Sure! {"a":{"b":2}} Hope it helps')).toBe('{"a":{"b":2}}');
  });
});

describe("listProviderModels", () => {
  it("flags OpenRouter's free image models and lists them first", async () => {
    fetchMock.mockResolvedValue(
      json({
        data: [
          {
            id: "paid/vision",
            architecture: { input_modalities: ["text", "image"] },
            pricing: { prompt: "0.000001", completion: "0.000002" },
          },
          {
            id: "free/text-only",
            architecture: { input_modalities: ["text"] },
            pricing: { prompt: "0", completion: "0" },
          },
          {
            id: "free/vision:free",
            architecture: { input_modalities: ["text", "image"] },
            pricing: { prompt: "0", completion: "0" },
          },
        ],
      }),
    );
    const models = await listProviderModels({
      provider: "openai",
      apiKey: "or-key",
      baseUrl: "https://openrouter.ai/api/v1",
    });
    expect(models.map((m) => m.id)).toEqual(["free/vision:free", "paid/vision", "free/text-only"]);
    expect(models[0]).toEqual({ id: "free/vision:free", vision: true, free: true });
  });

  it("lists plain OpenAI-style model ids (e.g. Groq) without flags", async () => {
    fetchMock.mockResolvedValue(json({ data: [{ id: "b-model" }, { id: "a-model" }] }));
    const models = await listProviderModels({
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://api.groq.com/openai/v1",
    });
    expect(models.map((m) => m.id)).toEqual(["a-model", "b-model"]);
  });
});
