import { AiError } from "@/lib/ai/errors";
import { type AiProvider, MAX_AI_IMAGES, PROVIDER_DEFAULTS } from "@/lib/ai/providers";
import { openSecret, sealSecret, secretHint } from "@/lib/secret-box";
import type { AiConfigInput } from "@/lib/validations/ai.schema";
import AiConfig, { type IAiConfig } from "@/models/AiConfig";

/** Everything the auto-fill needs to call a provider. Server-only (holds the key). */
export type ResolvedAiConfig = {
  source: "admin" | "env";
  provider: AiProvider;
  baseUrl?: string;
  model: string;
  fallbackModel?: string;
  maxImages: number;
  apiKey: string;
};

function envConfig(): ResolvedAiConfig | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    source: "env",
    provider: "gemini",
    model: process.env.GEMINI_MODEL?.trim() || PROVIDER_DEFAULTS.gemini.model,
    fallbackModel:
      process.env.GEMINI_FALLBACK_MODEL?.trim() || PROVIDER_DEFAULTS.gemini.fallbackModel,
    maxImages: MAX_AI_IMAGES,
    apiKey,
  };
}

async function loadStored() {
  return AiConfig.findOne().select("+apiKeyEncrypted").lean<IAiConfig>();
}

function decrypt(sealed: string) {
  try {
    return openSecret(sealed);
  } catch {
    throw new AiError(
      "not_configured",
      "The saved AI key can't be read (was AUTH_SECRET changed?) - enter it again in Settings",
    );
  }
}

/** Admin settings win when they include a key; otherwise the GEMINI_* env vars. */
export async function getResolvedAiConfig(): Promise<ResolvedAiConfig | null> {
  const stored = await loadStored();
  if (stored?.apiKeyEncrypted) {
    return {
      source: "admin",
      provider: stored.provider,
      baseUrl: stored.baseUrl || undefined,
      model: stored.model,
      fallbackModel: stored.fallbackModel || undefined,
      maxImages: stored.maxImages,
      apiKey: decrypt(stored.apiKeyEncrypted),
    };
  }
  return envConfig();
}

/** Safe for the admin UI: no key, no ciphertext - just the hint. */
export async function getAiConfigForAdmin() {
  const stored = await AiConfig.findOne().lean<IAiConfig>();
  return {
    config: stored
      ? {
          provider: stored.provider,
          preset: stored.preset,
          baseUrl: stored.baseUrl,
          model: stored.model,
          fallbackModel: stored.fallbackModel,
          maxImages: stored.maxImages,
          apiKeyHint: stored.apiKeyHint,
        }
      : null,
    envFallback: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export async function saveAiConfig(input: AiConfigInput) {
  const stored = await loadStored();
  // A key belongs to one provider/host - never carry it over to another one.
  const sameEndpoint =
    stored?.provider === input.provider && (stored?.baseUrl ?? "") === (input.baseUrl ?? "");

  const set: Record<string, unknown> = {
    provider: input.provider,
    model: input.model,
    maxImages: input.maxImages,
  };
  const unset: Record<string, 1> = {};
  for (const key of ["preset", "baseUrl", "fallbackModel"] as const) {
    if (input[key]) set[key] = input[key];
    else unset[key] = 1;
  }

  if (input.apiKey) {
    set.apiKeyEncrypted = sealSecret(input.apiKey);
    set.apiKeyHint = secretHint(input.apiKey);
  } else if (input.removeKey || !sameEndpoint) {
    unset.apiKeyEncrypted = 1;
    unset.apiKeyHint = 1;
  }

  await AiConfig.findOneAndUpdate(
    {},
    { $set: set, ...(Object.keys(unset).length > 0 && { $unset: unset }) },
    { upsert: true },
  );
}

/**
 * Connection details for "Load models" / "Test": a key typed in the form wins;
 * otherwise the stored key, but only for the same provider and host.
 */
export async function resolveConnection(input: {
  provider: AiProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}) {
  let apiKey = input.apiKey?.trim();
  if (!apiKey) {
    const stored = await loadStored();
    const sameEndpoint =
      stored?.provider === input.provider && (stored?.baseUrl ?? "") === (input.baseUrl ?? "");
    if (stored?.apiKeyEncrypted && sameEndpoint) apiKey = decrypt(stored.apiKeyEncrypted);
    else if (input.provider === "gemini" && !stored?.apiKeyEncrypted) apiKey = envConfig()?.apiKey;
  }
  if (!apiKey) throw new AiError("not_configured", "Enter the API key for this provider");
  return { provider: input.provider, baseUrl: input.baseUrl, model: input.model, apiKey };
}
