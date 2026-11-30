/**
 * Claude via the official Anthropic SDK: base64 image blocks plus structured
 * output (`output_config.format` json_schema), so replies match the template.
 */
import Anthropic from "@anthropic-ai/sdk";
import { type DraftCall, draftJsonSchema } from "./draft-prompt";
import { AiError } from "./errors";

// Models that support server-side refusal fallbacks ("default" routes by
// refusal category, so there's no fallback model list to maintain).
const SERVER_FALLBACK_MODELS = /^claude-(opus-5-5|sonnet-5-5|fable-5-[12])$/;

function client(apiKey: string, timeoutMs: number) {
  // Our own loop tries the fallback model, so no SDK-level retries.
  return new Anthropic({ apiKey, maxRetries: 0, timeout: timeoutMs });
}

function mapError(err: unknown): AiError {
  if (
    err instanceof Anthropic.AuthenticationError ||
    err instanceof Anthropic.PermissionDeniedError
  ) {
    return new AiError("not_configured", `${err.status} Claude rejected the API key`);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiError("rate_limited", "Claude rate limit reached - try again in a minute");
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new AiError("upstream", `404 Claude model not found - check the model name`);
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new AiError("upstream", "The AI took too long - try again");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AiError("upstream", "Couldn't reach Claude");
  }
  if (err instanceof Anthropic.APIError) {
    return new AiError(
      "upstream",
      err.status && err.status >= 500
        ? "Claude is busy right now - try again shortly"
        : `${err.status} ${err.message}`,
    );
  }
  return new AiError("upstream", err instanceof Error ? err.message : "Claude request failed");
}

export function buildClaudeContent(call: DraftCall): Anthropic.ContentBlockParam[] {
  const content: Anthropic.ContentBlockParam[] = [{ type: "text", text: call.prompt }];
  call.images.forEach((image, i) => {
    content.push({ type: "text", text: `Photo ${i + 1}:` });
    content.push({
      type: "image",
      source: { type: "base64", media_type: image.mimeType, data: image.data },
    });
  });
  return content;
}

export async function anthropicGenerate(call: DraftCall): Promise<string> {
  const request = {
    model: call.model,
    max_tokens: 16000,
    messages: [{ role: "user" as const, content: buildClaudeContent(call) }],
    output_config: {
      format: {
        type: "json_schema" as const,
        schema: draftJsonSchema(call.categories, call.colors),
      },
    },
  };

  let response: { content: { type: string; text?: string }[]; stop_reason: string | null };
  try {
    response = SERVER_FALLBACK_MODELS.test(call.model)
      ? await client(call.apiKey, call.timeoutMs).beta.messages.create({
          ...request,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        })
      : await client(call.apiKey, call.timeoutMs).messages.create(request);
  } catch (err) {
    throw mapError(err);
  }

  if (response.stop_reason === "refusal") {
    throw new AiError("bad_response", "Claude declined to describe these photos");
  }
  if (response.stop_reason === "max_tokens") {
    throw new AiError("bad_response", "Claude's reply was cut off - try again");
  }
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

export async function anthropicListModels(apiKey: string) {
  try {
    const models: { id: string; vision: boolean; free: boolean }[] = [];
    for await (const model of client(apiKey, 15_000).models.list()) {
      models.push({ id: model.id, vision: true, free: false });
    }
    return models;
  } catch (err) {
    throw mapError(err);
  }
}
