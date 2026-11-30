import {
  getAiConfigForAdmin,
  getResolvedAiConfig,
  resolveConnection,
  saveAiConfig,
} from "@/lib/services/ai-config.service";
import { clearTestDB, connectTestDB, disconnectTestDB } from "@/lib/test/mongo";
import AiConfig from "@/models/AiConfig";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(async () => {
  await connectTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

beforeEach(async () => {
  await clearTestDB();
  vi.stubEnv("AUTH_SECRET", "test-auth-secret-at-least-32-chars-long");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_MODEL", "");
  vi.stubEnv("GEMINI_FALLBACK_MODEL", "");
});

afterEach(() => vi.unstubAllEnvs());

const groq = {
  provider: "openai" as const,
  preset: "groq" as const,
  baseUrl: "https://api.groq.com/openai/v1",
  model: "vision-model",
  maxImages: 5,
};

describe("getResolvedAiConfig", () => {
  it("returns null when nothing is configured anywhere", async () => {
    expect(await getResolvedAiConfig()).toBeNull();
  });

  it("falls back to the GEMINI_* environment variables", async () => {
    vi.stubEnv("GEMINI_API_KEY", "env-gemini-key");
    expect(await getResolvedAiConfig()).toEqual({
      source: "env",
      provider: "gemini",
      model: "gemini-2.5-flash",
      fallbackModel: "gemini-flash-lite-latest",
      maxImages: 8,
      apiKey: "env-gemini-key",
    });
  });

  it("prefers the admin config, decrypting the stored key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "env-gemini-key");
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });

    expect(await getResolvedAiConfig()).toMatchObject({
      source: "admin",
      provider: "openai",
      baseUrl: groq.baseUrl,
      model: "vision-model",
      maxImages: 5,
      apiKey: "gsk_secret_value_1234",
    });
  });

  it("ignores an admin config that has no key yet", async () => {
    vi.stubEnv("GEMINI_API_KEY", "env-gemini-key");
    await saveAiConfig(groq);
    expect((await getResolvedAiConfig())?.source).toBe("env");
  });
});

describe("saveAiConfig", () => {
  it("stores the key encrypted and exposes only a hint to the admin UI", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });

    const raw = await AiConfig.findOne().select("+apiKeyEncrypted").lean();
    expect(raw?.apiKeyEncrypted).not.toContain("gsk_secret");

    const forAdmin = await getAiConfigForAdmin();
    expect(forAdmin.config).toMatchObject({ model: "vision-model", apiKeyHint: "••••1234" });
    expect(JSON.stringify(forAdmin)).not.toContain("gsk_secret");
    expect(JSON.stringify(forAdmin)).not.toContain(raw!.apiKeyEncrypted!);
  });

  it("keeps the stored key when the form leaves the key blank", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });
    await saveAiConfig({ ...groq, model: "another-model" });
    expect(await getResolvedAiConfig()).toMatchObject({
      model: "another-model",
      apiKey: "gsk_secret_value_1234",
    });
  });

  it("drops the stored key when switching provider or host without a new key", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });
    await saveAiConfig({
      ...groq,
      preset: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
    });
    // Never send one provider's key to another.
    expect((await getAiConfigForAdmin()).config?.apiKeyHint).toBeUndefined();
    expect(await getResolvedAiConfig()).toBeNull();
  });

  it("removes the key on request", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });
    await saveAiConfig({ ...groq, removeKey: true });
    expect(await getResolvedAiConfig()).toBeNull();
  });
});

describe("resolveConnection", () => {
  it("uses a key typed in the form before falling back to the stored one", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });

    expect(
      await resolveConnection({
        provider: "openai",
        baseUrl: groq.baseUrl,
        apiKey: "typed-key-999",
      }),
    ).toMatchObject({ apiKey: "typed-key-999" });
    expect(await resolveConnection({ provider: "openai", baseUrl: groq.baseUrl })).toMatchObject({
      apiKey: "gsk_secret_value_1234",
    });
  });

  it("never reuses the stored key for a different host", async () => {
    await saveAiConfig({ ...groq, apiKey: "gsk_secret_value_1234" });
    await expect(
      resolveConnection({ provider: "openai", baseUrl: "https://openrouter.ai/api/v1" }),
    ).rejects.toMatchObject({ code: "not_configured" });
  });
});
