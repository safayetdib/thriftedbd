/**
 * Any OpenAI-compatible /chat/completions API: Groq, OpenRouter, Kimi
 * (Moonshot), OpenAI, or a custom base URL. Structured output support varies
 * between hosts and models, so json_schema is tried first, then json_object.
 */
import { type DraftCall, draftJsonSchema } from "./draft-prompt";
import { AiError } from "./errors";
import { mapHttpError, networkError } from "./gemini";

const SITE_URL = "https://thriftedbd.com";

function endpoint(baseUrl: string | undefined, path: string) {
  if (!baseUrl) throw new AiError("not_configured", "Set the provider's base URL");
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function headers(apiKey: string) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    // OpenRouter uses these to attribute traffic; other hosts ignore them.
    "HTTP-Referer": SITE_URL,
    "X-Title": "thriftedBD admin",
  };
}

async function errorMessage(res: Response) {
  const detail = await res.text().catch(() => "");
  try {
    const json = JSON.parse(detail) as { error?: { message?: string } | string };
    return typeof json.error === "string" ? json.error : (json.error?.message ?? detail);
  } catch {
    return detail;
  }
}

export function buildChatRequest(call: DraftCall, responseFormat: object | null) {
  const content: object[] = [{ type: "text", text: call.prompt }];
  call.images.forEach((image, i) => {
    content.push({ type: "text", text: `Photo ${i + 1}:` });
    content.push({
      type: "image_url",
      image_url: { url: `data:${image.mimeType};base64,${image.data}` },
    });
  });
  return {
    model: call.model,
    messages: [{ role: "user", content }],
    temperature: 0.4,
    max_tokens: 4000,
    ...(responseFormat && { response_format: responseFormat }),
  };
}

export async function openaiGenerate(call: DraftCall): Promise<string> {
  const formats = [
    {
      type: "json_schema",
      json_schema: {
        name: "product_draft",
        strict: true,
        schema: draftJsonSchema(call.categories, call.colors),
      },
    },
    { type: "json_object" },
    null,
  ];

  for (const format of formats) {
    let res: Response;
    try {
      res = await fetch(endpoint(call.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: headers(call.apiKey),
        body: JSON.stringify(buildChatRequest(call, format)),
        signal: AbortSignal.timeout(call.timeoutMs),
      });
    } catch (err) {
      if (err instanceof AiError) throw err;
      throw networkError(err);
    }

    if (!res.ok) {
      const message = await errorMessage(res);
      // This model/host can't do that output mode - try the next, looser one.
      if (
        res.status === 400 &&
        /response_format|json_schema|json_object|structured|schema/i.test(message)
      ) {
        continue;
      }
      throw mapHttpError(res.status, message);
    }

    const json = (await res.json()) as {
      choices?: {
        message?: { content?: string | { text?: string }[] | null };
        finish_reason?: string;
      }[];
      error?: { message?: string };
    };
    if (json.error) throw new AiError("upstream", json.error.message ?? "AI request failed");
    const raw = json.choices?.[0]?.message?.content;
    const text = Array.isArray(raw) ? raw.map((p) => p.text ?? "").join("") : (raw ?? "");
    if (!text) {
      const reason = json.choices?.[0]?.finish_reason;
      throw new AiError("bad_response", `The AI returned no text${reason ? ` (${reason})` : ""}`);
    }
    return text;
  }
  throw new AiError("bad_response", "This model doesn't support JSON replies");
}

type ListedModel = {
  id: string;
  architecture?: { input_modalities?: string[]; modality?: string };
  pricing?: { prompt?: string; completion?: string };
};

export async function openaiListModels(apiKey: string, baseUrl?: string) {
  let res: Response;
  try {
    res = await fetch(endpoint(baseUrl, "/models"), {
      headers: headers(apiKey),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    if (err instanceof AiError) throw err;
    throw networkError(err);
  }
  if (!res.ok) throw mapHttpError(res.status, await errorMessage(res));
  const json = (await res.json()) as { data?: ListedModel[] };

  return (json.data ?? []).map((m) => {
    // OpenRouter describes modalities and pricing; other hosts don't.
    const modalities = m.architecture?.input_modalities;
    const vision = modalities
      ? modalities.includes("image")
      : m.architecture?.modality
        ? m.architecture.modality.split("->")[0].includes("image")
        : undefined;
    const free = m.pricing
      ? Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0
      : undefined;
    return { id: m.id, vision, free };
  });
}
