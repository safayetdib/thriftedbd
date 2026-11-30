/**
 * Side-by-side check of Gemini models for product auto-fill: speed, tokens and
 * what each one finds (defects especially), using real product photos and the
 * exact production prompt/schema. Read-only - nothing is saved to products.
 *
 *   node --env-file=.env.local --import tsx scripts/compare-ai-models.ts \
 *     --models gemini-flash-latest,gemini-flash-lite-latest \
 *     --products <id>,<id> --label baseline --out /tmp/ai-eval.json
 *     [--prompt-module ./alt-prompt.ts] [--max-images 8]
 *
 * Uses GEMINI_API_KEY. Photos are shrunk to 768px JPEG like the admin form does
 * (macOS `sips`).
 */
import { prepareDraft } from "@/lib/ai/draft-prompt";
import { buildGeminiRequest } from "@/lib/ai/gemini";
import { getCategoryTreeOptions } from "@/lib/services/category.service";
import { getActiveColors } from "@/lib/services/color.service";
import { productDraftSchema } from "@/lib/validations/ai.schema";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import mongoose from "mongoose";
import { tmpdir } from "os";
import path from "path";
import Product from "@/models/Product";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const models = (arg("models") ?? "gemini-flash-latest,gemini-flash-lite-latest").split(",");
const productIds = (arg("products") ?? "").split(",").filter(Boolean);
const label = arg("label") ?? "run";
const out = arg("out");
const maxImages = Number(arg("max-images") ?? 8);
// Optional: a module exporting an alternative `prepareDraft`, to compare prompt versions.
const promptModule = arg("prompt-module");

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
if (productIds.length === 0) throw new Error("Pass --products <id,id,…>");

const workDir = mkdtempSync(path.join(tmpdir(), "ai-eval-"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function photoForAi(url: string, n: number) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Photo ${url} → ${res.status}`);
  const src = path.join(workDir, `src-${n}`);
  const dst = path.join(workDir, `ai-${n}.jpg`);
  writeFileSync(src, Buffer.from(await res.arrayBuffer()));
  execFileSync(
    "sips",
    ["-s", "format", "jpeg", "-s", "formatOptions", "80", "-Z", "768", src, "--out", dst],
    {
      stdio: "ignore",
    },
  );
  return { mimeType: "image/jpeg" as const, data: readFileSync(dst).toString("base64") };
}

type Usage = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
  promptTokensDetails?: { modality: string; tokenCount: number }[];
};

async function callGemini(model: string, body: unknown) {
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey! },
          body: JSON.stringify(body),
          // Production gives up at 25-50s; anything slower is a failure for us too.
          signal: AbortSignal.timeout(60_000),
        },
      );
    } catch (err) {
      // A timeout counts as a result (the model is unusable right now), not a crash.
      return { ms: Date.now() - started, error: err instanceof Error ? err.name : "fetch failed" };
    }
    const ms = Date.now() - started;
    if ((res.status === 429 || res.status === 503) && attempt < 3) {
      console.error(`  ${model}: ${res.status}, retrying in 30s…`);
      await sleep(30_000);
      continue;
    }
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: Usage;
      modelVersion?: string;
      error?: { message?: string };
    };
    if (!res.ok) return { ms, error: `${res.status} ${json.error?.message ?? ""}`.slice(0, 160) };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return { ms, text, usage: json.usageMetadata, version: json.modelVersion };
  }
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI!);
  const [categoryOptions, colorDocs] = await Promise.all([
    getCategoryTreeOptions(),
    getActiveColors(),
  ]);
  const colors = colorDocs.map((c) => ({ _id: String(c._id), label: c.name.en }));
  // Exactly what production sends (short codes, same prompt and schema),
  // unless --prompt-module swaps in another prompt version.
  const prepare: typeof prepareDraft = promptModule
    ? (await import(path.resolve(promptModule))).prepareDraft
    : prepareDraft;
  const prepared = prepare(categoryOptions, colors);
  console.log(`prompt: ${promptModule ?? "production"} (${prepared.prompt.length} chars)`);
  const results: unknown[] = [];

  for (const id of productIds) {
    const product = await Product.findById(id).lean<{
      title: { en: string };
      images: { url: string; order?: number }[];
      description?: { en?: string };
    }>();
    if (!product) throw new Error(`No product ${id}`);
    const urls = [...product.images]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .slice(0, maxImages)
      .map((img) => img.url);
    const images = await Promise.all(urls.map(photoForAi));
    const listed = product.description?.en?.match(/Defects:\n([\s\S]*?)(\n\n|$)/)?.[1] ?? "";
    console.log(
      `\n■ ${product.title.en} (${images.length} photos)\n  listing says: ${listed.replace(/\n/g, " ")}`,
    );

    const body = buildGeminiRequest({
      prompt: prepared.prompt,
      images,
      categories: prepared.categories,
      colors: prepared.colors,
    });
    for (const model of models) {
      const r = await callGemini(model, body);
      let draft: ReturnType<typeof productDraftSchema.parse> | null = null;
      let parseError: string | undefined;
      if ("text" in r && r.text) {
        try {
          draft = productDraftSchema.parse(JSON.parse(r.text));
        } catch (err) {
          parseError = err instanceof Error ? err.message.slice(0, 120) : "parse failed";
        }
      }
      const u = "usage" in r ? r.usage : undefined;
      const imageTokens = u?.promptTokensDetails?.find((d) => d.modality === "IMAGE")?.tokenCount;
      const textTokens = u?.promptTokensDetails?.find((d) => d.modality === "TEXT")?.tokenCount;
      const row = {
        label,
        product: product.title.en,
        productId: id,
        model,
        version: "version" in r ? r.version : undefined,
        ms: r.ms,
        error: "error" in r ? r.error : parseError,
        tokens: {
          promptText: textTokens,
          images: imageTokens,
          output: u?.candidatesTokenCount,
          thinking: u?.thoughtsTokenCount,
          total: u?.totalTokenCount,
        },
        title: draft?.title,
        condition: draft?.condition,
        category:
          categoryOptions.find((c) => c._id === prepared.decodeCategory(draft?.categoryId ?? ""))
            ?.label ?? `? ${draft?.categoryId}`,
        color:
          colors.find((c) => c._id === prepared.decodeColor(draft?.colorId ?? ""))?.label ?? "-",
        defects: draft?.defects,
        listedDefects: listed,
      };
      results.push(row);
      console.log(
        `  ${model.padEnd(26)} ${(r.ms / 1000).toFixed(1).padStart(5)}s  ` +
          `tok text=${textTokens} img=${imageTokens} out=${u?.candidatesTokenCount} think=${u?.thoughtsTokenCount ?? 0} total=${u?.totalTokenCount}` +
          (row.error
            ? `  ERROR ${row.error}`
            : `\n     ${draft?.condition} · ${row.category} · ${row.color} · "${draft?.title}"\n     defects: ${JSON.stringify(draft?.defects)}`),
      );
      await sleep(4_000); // stay polite to the free tier
    }
  }

  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
