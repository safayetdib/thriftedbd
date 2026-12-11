import {
  AI_PROVIDERS,
  MAX_AI_IMAGES,
  OPENAI_PRESET_KEYS,
  type OpenAiPreset,
} from "@/lib/ai/providers";
import { z } from "zod";

export const MAX_DRAFT_IMAGES = MAX_AI_IMAGES;
// ~768px JPEGs are 60–200KB; base64 adds a third. 600K chars leaves headroom.
const MAX_IMAGE_BASE64_CHARS = 600_000;

export const productDraftRequestSchema = z.object({
  images: z
    .array(
      z.object({
        mimeType: z.enum(["image/jpeg", "image/webp", "image/png"]),
        data: z
          .string()
          .min(1)
          .max(MAX_IMAGE_BASE64_CHARS, "Image too large - resize before sending")
          .regex(/^[A-Za-z0-9+/]+=*$/, "Image must be base64"),
      }),
    )
    .min(1, "Add at least one photo")
    .max(MAX_DRAFT_IMAGES, `At most ${MAX_DRAFT_IMAGES} photos`),
});

export type ProductDraftRequest = z.infer<typeof productDraftRequestSchema>;

/** Shape the model must return (also enforced as Gemini's responseSchema). */
export const productDraftSchema = z.object({
  title: z.string().min(1).max(120),
  brand: z.string().max(60),
  categoryId: z.string(),
  colorId: z.string(),
  /** Colour the model saw when none of the shop's colours fit; "" otherwise. */
  newColor: z.string().max(60).default(""),
  condition: z.enum(["Excellent", "Good", "Fair"]),
  sizeLabel: z.string().max(30),
  intro: z.string().min(1),
  features: z.array(z.string().min(1)).max(12),
  defects: z.array(z.string().min(1)).max(15),
  facebookBody: z.string().min(1),
  instagramCaption: z.string().min(1),
  hashtags: z.array(z.string()).max(25),
});

export type ProductDraft = z.infer<typeof productDraftSchema> & {
  /** Set when the server created (or re-enabled) a colour for `newColor`. */
  createdColor?: { _id: string; name: { en: string } };
};

/** Saved on the product so admins can copy the post text any time. */
export const socialPostInput = z.object({
  facebookBody: z.string().max(3000).optional(),
  instagramCaption: z.string().max(2200).optional(),
  hashtags: z.array(z.string().max(60)).max(30).optional(),
  generatedAt: z.coerce.date().optional(),
});

/** Admin AI settings form. `apiKey` is only sent when replacing the key. */
export const aiConfigInputSchema = z
  .object({
    provider: z.enum(AI_PROVIDERS),
    preset: z.enum(OPENAI_PRESET_KEYS as [OpenAiPreset, ...OpenAiPreset[]]).optional(),
    baseUrl: z.string().trim().url("Base URL must be a full https:// URL").optional(),
    model: z.string().trim().min(1, "Choose a model").max(120),
    fallbackModel: z.string().trim().max(120).optional(),
    maxImages: z.number().int().min(1).max(MAX_AI_IMAGES),
    apiKey: z.string().trim().min(8, "That API key looks too short").max(500).optional(),
    removeKey: z.boolean().optional(),
  })
  .refine((c) => c.provider !== "openai" || Boolean(c.baseUrl), {
    message: "OpenAI-compatible providers need a base URL",
    path: ["baseUrl"],
  });

export type AiConfigInput = z.infer<typeof aiConfigInputSchema>;

/** Load-models / test requests may carry a not-yet-saved key. */
export const aiConnectionInputSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  baseUrl: z.string().trim().url().optional(),
  model: z.string().trim().max(120).optional(),
  apiKey: z.string().trim().max(500).optional(),
});
