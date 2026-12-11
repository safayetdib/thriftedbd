import { anthropicGenerate, anthropicListModels } from "@/lib/ai/anthropic";
import { type DraftCall, type DraftImage, type Option, prepareDraft } from "@/lib/ai/draft-prompt";
import { AiError } from "@/lib/ai/errors";
import { geminiGenerate, geminiListModels } from "@/lib/ai/gemini";
import { openaiGenerate, openaiListModels } from "@/lib/ai/openai-compatible";
import type { AiProvider } from "@/lib/ai/providers";
import { getResolvedAiConfig, type ResolvedAiConfig } from "@/lib/services/ai-config.service";
import { getCategoryTreeOptions } from "@/lib/services/category.service";
import { findOrCreateColorByName, getActiveColors } from "@/lib/services/color.service";
import { type ProductDraft, productDraftSchema } from "@/lib/validations/ai.schema";

/**
 * Product listing drafts from photos, through whichever provider the admin set
 * up (Gemini, Claude, or any OpenAI-compatible host). Every provider's reply
 * goes through the same JSON parse, schema check and id check. Shop boilerplate
 * (Please Note, price, delivery, payment, contact) is added in lib/listing-copy.
 */

export { AiError };

// Two attempts must fit inside Netlify's 60s function limit.
const TIMEOUT_WITH_FALLBACK_MS = 25_000;
const TIMEOUT_SINGLE_MS = 50_000;

const GENERATORS: Record<AiProvider, (call: DraftCall) => Promise<string>> = {
  gemini: geminiGenerate,
  anthropic: anthropicGenerate,
  openai: openaiGenerate,
};

/** Pulls the JSON object out of a reply that may be fenced or have prose around it. */
export function extractJson(text: string) {
  const unfenced = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  return start >= 0 && end > start ? unfenced.slice(start, end + 1) : unfenced;
}

export async function requestProductDraft(input: {
  images: DraftImage[];
  categories: Option[];
  colors: Option[];
  config: ResolvedAiConfig;
}): Promise<ProductDraft & { model: string }> {
  const { config } = input;
  const models = [...new Set([config.model, config.fallbackModel].filter(Boolean))] as string[];
  const generate = GENERATORS[config.provider];
  const draft = prepareDraft(input.categories, input.colors, {
    jsonHint: config.provider === "openai",
  });
  const base = {
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    prompt: draft.prompt,
    images: input.images.slice(0, config.maxImages),
    categories: draft.categories,
    colors: draft.colors,
    timeoutMs: models.length > 1 ? TIMEOUT_WITH_FALLBACK_MS : TIMEOUT_SINGLE_MS,
  };

  // Free tiers are often briefly overloaded, rate limited or slow - and a model
  // may have been renamed - so try the fallback model once before giving up.
  let text: string | undefined;
  let usedModel = models[0];
  let lastError: AiError | undefined;
  for (const model of models) {
    try {
      text = await generate({ ...base, model });
      usedModel = model;
      break;
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      lastError = err;
      if (err.code !== "rate_limited" && err.code !== "upstream") throw err;
    }
  }
  if (text === undefined) throw lastError!;
  if (lastError) console.warn(`AI draft: used fallback ${usedModel} after "${lastError.message}"`);

  let parsed: ProductDraft;
  try {
    parsed = productDraftSchema.parse(JSON.parse(extractJson(text)));
  } catch {
    throw new AiError("bad_response", "The AI reply didn't match the listing template");
  }

  // Codes the model made up (schema enums should prevent it) decode to "".
  const colorId = draft.decodeColor(parsed.colorId);
  return {
    ...parsed,
    categoryId: draft.decodeCategory(parsed.categoryId),
    colorId,
    newColor: colorId ? "" : tidyColorName(parsed.newColor),
    model: usedModel,
  };
}

/** "  olive  green " → "Olive Green", so new colours match the shop's naming. */
function tidyColorName(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

async function shopOptions() {
  const [categories, colors] = await Promise.all([getCategoryTreeOptions(), getActiveColors()]);
  return { categories, colors: colors.map((c) => ({ _id: String(c._id), label: c.name.en })) };
}

/** Uses the admin AI settings (or the GEMINI_* env fallback). */
export async function draftProductFromPhotos(images: DraftImage[]) {
  const config = await getResolvedAiConfig();
  if (!config) {
    throw new AiError("not_configured", "No AI provider is set up - add one in Settings → AI");
  }
  const draft = await requestProductDraft({ images, config, ...(await shopOptions()) });
  if (draft.colorId || !draft.newColor) return draft;

  // No shop colour fitted: add the one the AI saw so the product can use it.
  const color = await findOrCreateColorByName(draft.newColor);
  if (!color) return draft;
  const createdColor = { _id: String(color._id), name: { en: color.name.en as string } };
  return { ...draft, colorId: createdColor._id, createdColor };
}

/** Settings → AI "Test": one real draft on a sample photo, timed. */
export async function testAiConnection(config: ResolvedAiConfig, sample: DraftImage) {
  const started = Date.now();
  const draft = await requestProductDraft({ images: [sample], config, ...(await shopOptions()) });
  return { model: draft.model, ms: Date.now() - started, title: draft.title };
}

export async function listProviderModels(conn: {
  provider: AiProvider;
  apiKey: string;
  baseUrl?: string;
}) {
  const models =
    conn.provider === "gemini"
      ? await geminiListModels(conn.apiKey)
      : conn.provider === "anthropic"
        ? await anthropicListModels(conn.apiKey)
        : await openaiListModels(conn.apiKey, conn.baseUrl);
  // Free + image-capable first (where the host says so), then alphabetical.
  const rank = (m: { vision?: boolean; free?: boolean }) =>
    (m.vision === false ? 2 : 0) + (m.free ? 0 : 1);
  return models.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}
