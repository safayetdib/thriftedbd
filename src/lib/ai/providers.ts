/**
 * AI providers the auto-fill can use. Shared by the admin settings UI and the
 * server. "openai" covers every OpenAI-compatible API (Groq, OpenRouter, Kimi,
 * OpenAI, or any custom base URL) - they all accept /chat/completions.
 */

export const AI_PROVIDERS = ["gemini", "anthropic", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<AiProvider, string> = {
  gemini: "Google Gemini",
  anthropic: "Anthropic Claude",
  openai: "OpenAI-compatible (Groq, OpenRouter, Kimi…)",
};

export const OPENAI_PRESETS = {
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    // Groq accepts at most 5 images per request.
    maxImages: 5,
    keysUrl: "https://console.groq.com/keys",
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    maxImages: 8,
    keysUrl: "https://openrouter.ai/settings/keys",
  },
  moonshot: {
    label: "Kimi (Moonshot)",
    baseUrl: "https://api.moonshot.ai/v1",
    maxImages: 8,
    keysUrl: "https://platform.moonshot.ai/console/api-keys",
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    maxImages: 8,
    keysUrl: "https://platform.openai.com/api-keys",
  },
  custom: { label: "Custom", baseUrl: "", maxImages: 8, keysUrl: "" },
} as const;
export type OpenAiPreset = keyof typeof OPENAI_PRESETS;
export const OPENAI_PRESET_KEYS = Object.keys(OPENAI_PRESETS) as OpenAiPreset[];

export const PROVIDER_DEFAULTS: Record<
  AiProvider,
  { model: string; fallbackModel: string; keysUrl: string }
> = {
  // Measured on real listings (scripts/compare-ai-models.ts): 2.5 Flash caught
  // the most defects at ~4k tokens; Flash-Lite is the fast, always-available
  // backup. "gemini-flash-latest" failed every request on the free tier.
  gemini: {
    model: "gemini-2.5-flash",
    fallbackModel: "gemini-flash-lite-latest",
    keysUrl: "https://aistudio.google.com/app/apikey",
  },
  anthropic: {
    model: "claude-opus-5-5",
    fallbackModel: "",
    keysUrl: "https://platform.claude.com/settings/keys",
  },
  // Model names differ per OpenAI-compatible host - pick one via "Load models".
  openai: { model: "", fallbackModel: "", keysUrl: "" },
};

export const MAX_AI_IMAGES = 8;
