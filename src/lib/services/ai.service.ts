import { getCategoryTreeOptions } from "@/lib/services/category.service";
import { getActiveColors } from "@/lib/services/color.service";
import {
  type ProductDraft,
  type ProductDraftRequest,
  productDraftSchema,
} from "@/lib/validations/ai.schema";

/**
 * Product listing drafts from photos via Gemini (REST, free tier). The model
 * returns strict JSON matching `productDraftSchema`; shop boilerplate (Please
 * Note, price, delivery, payment, contact) is added in code by lib/listing-copy.
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-flash-latest";
const FALLBACK_MODEL = "gemini-flash-lite-latest";
// Two attempts must fit inside Netlify's 60s function limit.
const REQUEST_TIMEOUT_MS = 25_000;

export class AiError extends Error {
  constructor(
    public code: "not_configured" | "rate_limited" | "bad_response" | "upstream",
    message: string,
  ) {
    super(message);
  }
}

type Option = { _id: string; label: string };

// Gemini rejects empty strings in a schema enum, so "no colour" needs a token.
const NO_COLOR = "none";

const INSTRUCTIONS = `You write product listings for thriftedBD, a Bangladeshi online shop selling imported preloved (thrifted) fashion and accessories. The photos (numbered) all show ONE item.

DEFECTS - most important. Our customers can't return items, so be thorough and honest. Inspect every photo closely for: stains, discoloration, yellowing, fading, pilling, fuzz, holes, tears, loose or broken stitching, frayed edges, scuffs, scratches, peeling or cracked prints/logos/leather, broken or missing zips, pulls, buttons or straps, stretched elastic, dirt, marks on lining. For each defect you can actually see, write where it is and which photo shows it, e.g. "Small light stain near the left cuff (photo 4)". Never invent defects. If you see none, return an empty list.

CONDITION: Excellent = no visible wear; Good = light wear or minor flaws; Fair = clearly visible defects.

FIELDS:
- title: brand + colour + item type + one distinctive detail, max 70 characters, no condition words.
- brand: only if a logo or label is visible, else "".
- categoryId / colorId: pick the closest id from the lists below (colorId "${NO_COLOR}" if none fits).
- sizeLabel: only if a size tag is clearly readable (e.g. "M", "32"), else "".
- intro: 3-5 plain, factual sentences on appearance, material (only if a tag shows it), closures, pockets and details. No hype.
- features: 4-10 short bullet phrases.
- facebookBody: 2-4 short friendly lines for a Bangladeshi shop page post, 1-2 emojis max, mention any defect honestly in one line. No price, delivery, contact, hashtags or photo numbers.
- instagramCaption: 1-2 short lines. No price, contact, hashtags or photo numbers.
- hashtags: 12-20 single words without "#": include thriftedbd, thriftbd, preloved, dhakafashion, the brand and item type.`;

function stringEnum(values: string[]) {
  return { type: "STRING", enum: values };
}

export function buildDraftRequest(input: {
  images: ProductDraftRequest["images"];
  categories: Option[];
  colors: Option[];
}) {
  const list = (options: Option[]) => options.map((o) => `${o._id} = ${o.label}`).join("\n");
  const prompt = `${INSTRUCTIONS}\n\nCATEGORIES:\n${list(input.categories)}\n\nCOLORS:\n${list(input.colors)}`;

  const parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] = [
    { text: prompt },
  ];
  input.images.forEach((image, i) => {
    parts.push({ text: `Photo ${i + 1}:` });
    parts.push({ inline_data: { mime_type: image.mimeType, data: image.data } });
  });

  const string = { type: "STRING" };
  const strings = { type: "ARRAY", items: string };
  return {
    contents: [{ parts }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
      responseSchema: {
        type: "OBJECT",
        properties: {
          title: string,
          brand: string,
          categoryId: stringEnum(input.categories.map((c) => c._id)),
          colorId: stringEnum([NO_COLOR, ...input.colors.map((c) => c._id)]),
          condition: stringEnum(["Excellent", "Good", "Fair"]),
          sizeLabel: string,
          intro: string,
          features: strings,
          defects: strings,
          facebookBody: string,
          instagramCaption: string,
          hashtags: strings,
        },
        required: [
          "title",
          "brand",
          "categoryId",
          "colorId",
          "condition",
          "sizeLabel",
          "intro",
          "features",
          "defects",
          "facebookBody",
          "instagramCaption",
          "hashtags",
        ],
      },
    },
  };
}

export async function requestProductDraft(input: {
  images: ProductDraftRequest["images"];
  categories: Option[];
  colors: Option[];
}): Promise<ProductDraft> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AiError("not_configured", "GEMINI_API_KEY is not set");
  const models = [
    ...new Set([
      process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
      process.env.GEMINI_FALLBACK_MODEL?.trim() || FALLBACK_MODEL,
    ]),
  ];
  const body = JSON.stringify(buildDraftRequest(input));

  // Free-tier models are often briefly overloaded (503), rate limited (429) or
  // slow; try the lighter fallback model once before giving up.
  let res: Response | undefined;
  let lastError: AiError | undefined;
  for (const model of models) {
    try {
      res = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      res = undefined;
      lastError = new AiError(
        "upstream",
        err instanceof Error && err.name === "TimeoutError"
          ? "The AI took too long - try again"
          : "Couldn't reach the AI service",
      );
      continue;
    }
    if (res.status === 429) {
      lastError = new AiError("rate_limited", "AI free-tier limit reached - try again in a minute");
      continue;
    }
    if (res.status >= 500) {
      lastError = new AiError("upstream", "The AI service is busy right now - try again shortly");
      continue;
    }
    break;
  }
  if (lastError && res?.ok) {
    console.warn(`AI draft: used fallback model after "${lastError.message}"`);
  }
  if (!res || res.status === 429 || res.status >= 500) throw lastError!;

  if (!res.ok) {
    // Google's error body explains bad keys/models; never includes the key.
    const detail = await res.text().catch(() => "");
    const message = (() => {
      try {
        return (JSON.parse(detail) as { error?: { message?: string } }).error?.message;
      } catch {
        return undefined;
      }
    })();
    // A bad key comes back as 400 "API key not valid" or 403; other 400s are ours.
    const badKey = res.status === 403 || /api key/i.test(message ?? "");
    throw new AiError(
      badKey ? "not_configured" : "upstream",
      `${res.status} ${message ?? "AI request failed"}`,
    );
  }

  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  let parsed: ProductDraft;
  try {
    parsed = productDraftSchema.parse(JSON.parse(text));
  } catch {
    const reason = json.candidates?.[0]?.finishReason;
    throw new AiError(
      "bad_response",
      `The AI reply didn't match the listing template${reason ? ` (${reason})` : ""}`,
    );
  }

  // The schema enum should prevent it, but never trust ids from a model.
  const known = (options: Option[], id: string) => (options.some((o) => o._id === id) ? id : "");
  return {
    ...parsed,
    categoryId: known(input.categories, parsed.categoryId),
    colorId: known(input.colors, parsed.colorId),
  };
}

/** Loads the shop's categories and colours, then asks the model for a draft. */
export async function draftProductFromPhotos(images: ProductDraftRequest["images"]) {
  const [categories, colors] = await Promise.all([getCategoryTreeOptions(), getActiveColors()]);
  return requestProductDraft({
    images,
    categories,
    colors: colors.map((c) => ({ _id: String(c._id), label: c.name.en })),
  });
}
