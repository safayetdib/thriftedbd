import { AI_PROVIDERS, OPENAI_PRESET_KEYS } from "@/lib/ai/providers";
import mongoose, { Schema } from "mongoose";

/**
 * Singleton: which AI provider/model the product auto-fill uses. Kept apart from
 * `Settings` so the encrypted API key never rides along with storefront reads.
 * (Not `extends Document`: its `model` field would clash with Document#model.)
 */
export interface IAiConfig {
  provider: (typeof AI_PROVIDERS)[number];
  /** OpenAI-compatible host preset (groq, openrouter…); unset for other providers. */
  preset?: (typeof OPENAI_PRESET_KEYS)[number];
  baseUrl?: string;
  model: string;
  fallbackModel?: string;
  maxImages: number;
  /** AES-GCM sealed key (lib/secret-box) - never returned to the client. */
  apiKeyEncrypted?: string;
  /** "••••abcd" - safe to show in the admin UI. */
  apiKeyHint?: string;
  updatedAt: Date;
}

const aiConfigSchema = new Schema<IAiConfig>(
  {
    provider: { type: String, enum: AI_PROVIDERS, required: true },
    preset: { type: String, enum: OPENAI_PRESET_KEYS },
    baseUrl: { type: String },
    model: { type: String, required: true },
    fallbackModel: { type: String },
    maxImages: { type: Number, default: 8 },
    apiKeyEncrypted: { type: String, select: false },
    apiKeyHint: { type: String },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export default mongoose.models.AiConfig ||
  mongoose.model<IAiConfig>("AiConfig", aiConfigSchema, "ai_config");
