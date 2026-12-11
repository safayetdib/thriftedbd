/**
 * Provider-neutral pieces of the product draft request: the instructions, the
 * category/colour lists and the JSON shape every provider must return.
 */

export type Option = { _id: string; label: string };
export type DraftImage = { mimeType: "image/jpeg" | "image/webp" | "image/png"; data: string };

// Some providers reject "" in a schema enum, so "no colour" needs a token.
export const NO_COLOR = "none";

export const DRAFT_KEYS = [
  "title",
  "brand",
  "categoryId",
  "colorId",
  "newColor",
  "condition",
  "sizeLabel",
  "intro",
  "features",
  "defects",
  "facebookBody",
  "instagramCaption",
  "hashtags",
] as const;

// Kept short on purpose - every word is paid for on every request. The defect
// checklist is the one part not to trim: it is what makes listings trustworthy.
const INSTRUCTIONS = `List ONE preloved item for thriftedBD, a Bangladeshi thrift shop. Photos are numbered.

DEFECTS (top priority - buyers can't return items): check every photo for stains, discoloration, yellowing, fading, pilling, holes, tears, loose or broken stitching, fraying, scuffs, scratches, peeling or cracked print/logo/leather, patina, faulty zips/buttons/straps, stretched elastic, dirt, lining marks. List each one you can see with its location and photo, e.g. "Light stain near left cuff (photo 4)". Never guess; [] if none.

condition: Excellent = no visible wear; Good = light wear or minor flaws; Fair = clear defects.
title: brand + colour + item + one detail, max 70 chars, no condition words.
brand: from a visible logo or label, else "".
categoryId, colorId: closest code from the lists; colorId "${NO_COLOR}" if no colour fits.
newColor: only when colorId is "${NO_COLOR}", the item's main colour in 1-2 plain words (e.g. "Olive Green"), else "".
sizeLabel: only from a readable size tag, else "".
intro: 2-4 factual sentences (look, material only if a tag shows it, closures, pockets). No hype.
features: 4-8 short phrases.
facebookBody: 2-3 friendly lines, max 2 emojis, mention any defect honestly. No price, contact, hashtags or photo numbers.
instagramCaption: 1 short line, same rules.
hashtags: 6-10 item words without "#" (brand, item type, style, colour). Shop tags are added automatically.`;

/**
 * Short codes (C1, K1…) instead of 24-character database ids: far fewer tokens
 * in the prompt and schema, and easier for small models to copy correctly.
 */
export function codeOptions(options: Option[], prefix: string) {
  const coded = options.map((o, i) => ({ _id: `${prefix}${i + 1}`, label: o.label }));
  const decode = (code: string) => options[coded.findIndex((c) => c._id === code)]?._id ?? "";
  return { coded, decode };
}

export function buildDraftPrompt(
  categories: Option[],
  colors: Option[],
  { jsonHint = false }: { jsonHint?: boolean } = {},
) {
  const list = (options: Option[]) => options.map((o) => `${o._id} ${o.label}`).join("\n");
  return [
    INSTRUCTIONS,
    `CATEGORIES:\n${list(categories)}`,
    `COLOURS:\n${list(colors)}`,
    // Only for providers without schema-constrained output (json_object mode).
    ...(jsonHint
      ? [
          `Reply with one JSON object with keys: ${DRAFT_KEYS.join(", ")}. features, defects and hashtags are string arrays; the rest are strings.`,
        ]
      : []),
  ].join("\n\n");
}

/**
 * Prompt + coded option lists for one draft request, and a decoder that maps the
 * model's codes back to real ids (blank when the model returns an unknown code).
 */
export function prepareDraft(
  categories: Option[],
  colors: Option[],
  options: { jsonHint?: boolean } = {},
) {
  const cats = codeOptions(categories, "C");
  const cols = codeOptions(colors, "K");
  return {
    prompt: buildDraftPrompt(cats.coded, cols.coded, options),
    categories: cats.coded,
    colors: cols.coded,
    decodeCategory: cats.decode,
    decodeColor: (code: string) => (code === NO_COLOR ? "" : cols.decode(code)),
  };
}

/** Standard JSON Schema for providers with structured output (Claude, OpenAI-style). */
export function draftJsonSchema(categories: Option[], colors: Option[]) {
  const string = { type: "string" };
  const strings = { type: "array", items: string };
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      title: string,
      brand: string,
      categoryId: { type: "string", enum: categories.map((c) => c._id) },
      colorId: { type: "string", enum: [NO_COLOR, ...colors.map((c) => c._id)] },
      newColor: string,
      condition: { type: "string", enum: ["Excellent", "Good", "Fair"] },
      sizeLabel: string,
      intro: string,
      features: strings,
      defects: strings,
      facebookBody: string,
      instagramCaption: string,
      hashtags: strings,
    },
    required: [...DRAFT_KEYS],
  };
}

/** Everything an adapter needs for one model call. */
export type DraftCall = {
  apiKey: string;
  baseUrl?: string;
  model: string;
  prompt: string;
  images: DraftImage[];
  categories: Option[];
  colors: Option[];
  timeoutMs: number;
};
