# Spec: Admin-configurable AI provider for auto-fill

## Problem

The AI auto-fill is tied to Gemini via environment variables. Model names
change every few months and free tiers move around. The owner wants to switch
provider, model and key (Gemini, Claude, Groq, OpenRouter, Kimi, any free AI)
from the admin panel, without a code change or redeploy.

## Goal

**Admin → Settings → AI**, restricted to superadmins, with:

- **Provider:**
  - Google Gemini
  - Anthropic Claude
  - OpenAI-compatible, with presets: Groq, OpenRouter, Kimi (Moonshot), OpenAI,
    or Custom (any base URL)
- **Main model and optional fallback model.** Free text, plus a
  **Load models** button that lists what the key can use. On OpenRouter the
  list is flagged with vision and free models.
- **API key:** write-only, encrypted at rest (AES-256-GCM, key derived from
  `AUTH_SECRET`). Only the last 4 characters are shown. Leaving the field
  blank keeps the stored key; there is an explicit **Remove key**.
- **Max photos per request:** default 8. The Groq preset uses 5, which is
  Groq's limit.
- **Test:** runs one real auto-fill on a small sample image and reports
  success, the model that answered, and the time taken.

If no admin config exists, the current `GEMINI_*` environment variables keep
working.

## Design

- `AiConfig` is a singleton collection, separate from `Settings`, so secrets
  never ride along with storefront settings reads. Its fields:
  - `provider`
  - `preset`
  - `baseUrl`
  - `model`
  - `fallbackModel`
  - `maxImages`
  - `apiKeyEncrypted`
  - `apiKeyHint`
- `getResolvedAiConfig()` returns the admin config if it is complete, else the
  environment config. Its `source` is `"admin"` or `"env"`.
- Adapters share one contract: `(config, model, prompt, images, jsonSchema) →
  raw JSON text`. Parsing, zod validation and id checks stay shared, so every
  provider gets the same safety net.
  - **Gemini:** as today (responseSchema).
  - **Claude:** the official `@anthropic-ai/sdk`, `messages.create` with
    `output_config.format` json_schema, base64 image blocks and
    `maxRetries: 0`.
    - A `refusal` stop reason becomes `bad_response`.
    - Server-side refusal fallbacks are on for the models that support them.
  - **OpenAI-compatible:** `POST {baseUrl}/chat/completions` with data-URL
    `image_url` parts.
    - It sends `response_format: json_schema`. On a 400 that names
      response_format it retries with `json_object`, because many free models
      lack json_schema support.
    - Code fences are stripped from the reply before parsing.
- Errors are reported the same way for every provider:
  - 401/403 or a bad key → `not_configured`
  - 429 → `rate_limited`
  - 5xx or timeout → try the fallback model
- Timeout per attempt: 25 s when a fallback model exists, otherwise 50 s, to
  stay inside Netlify's 60 s limit.

## Security

- The routes are superadmin-only, and changes go through a confirm dialog.
- The key is never returned to the client, never logged and never put in a URL.
- Without `AUTH_SECRET`, saving a key fails clearly instead of storing it in
  plain text.

## Tests

- Crypto: encrypt/decrypt round trip, tampering detected, wrong secret fails.
- Config resolution: admin config wins over env, env is used when nothing is
  set in admin, and the hint is the last 4 characters.
- Claude adapter: request shape, refusal handling, error mapping. Global fetch
  is mocked.
- OpenAI-compatible adapter:
  - request shape: images, schema, auth header
  - retry with json_object
  - stripping code fences
  - 401 → not_configured
- Model listing for the OpenAI-compatible and OpenRouter formats.
