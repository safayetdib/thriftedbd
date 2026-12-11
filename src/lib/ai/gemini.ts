import { AiError } from "./errors";
import { type DraftCall, type DraftImage, NO_COLOR, type Option } from "./draft-prompt";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

function stringEnum(values: string[]) {
  return { type: "STRING", enum: values };
}

/** Gemini request body - uses Gemini's own (OpenAPI-style) responseSchema. */
export function buildGeminiRequest(input: {
  prompt: string;
  images: DraftImage[];
  categories: Option[];
  colors: Option[];
}) {
  const parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] = [
    { text: input.prompt },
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
          newColor: string,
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
          "newColor",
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

async function errorMessage(res: Response) {
  const detail = await res.text().catch(() => "");
  try {
    return (JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? detail;
  } catch {
    return detail;
  }
}

/** Throws AiError; `rate_limited`/`upstream` mean "try the fallback model". */
export function mapHttpError(status: number, message: string): AiError {
  if (status === 429)
    return new AiError("rate_limited", "AI free-tier limit reached - try again in a minute");
  // A bad key comes back as 401/403, or a 400 that mentions the key.
  if (status === 401 || status === 403 || /api[ _-]?key/i.test(message)) {
    return new AiError("not_configured", `${status} ${message || "API key rejected"}`);
  }
  if (status >= 500)
    return new AiError("upstream", "The AI service is busy right now - try again shortly");
  return new AiError("upstream", `${status} ${message || "AI request failed"}`);
}

export function networkError(err: unknown) {
  return new AiError(
    "upstream",
    err instanceof Error && err.name === "TimeoutError"
      ? "The AI took too long - try again"
      : "Couldn't reach the AI service",
  );
}

export async function geminiGenerate(call: DraftCall): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${call.model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": call.apiKey },
      body: JSON.stringify(buildGeminiRequest(call)),
      signal: AbortSignal.timeout(call.timeoutMs),
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) throw mapHttpError(res.status, await errorMessage(res));

  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) {
    const reason = json.candidates?.[0]?.finishReason;
    throw new AiError("bad_response", `The AI returned no text${reason ? ` (${reason})` : ""}`);
  }
  return text;
}

export async function geminiListModels(apiKey: string) {
  const res = await fetch(`${API_BASE}?pageSize=200`, {
    headers: { "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(15_000),
  }).catch((err) => {
    throw networkError(err);
  });
  if (!res.ok) throw mapHttpError(res.status, await errorMessage(res));
  const json = (await res.json()) as {
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  };
  return (json.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => ({ id: m.name.replace(/^models\//, ""), vision: undefined, free: undefined }));
}
