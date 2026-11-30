"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AI_PROVIDERS,
  type AiProvider,
  MAX_AI_IMAGES,
  OPENAI_PRESET_KEYS,
  OPENAI_PRESETS,
  type OpenAiPreset,
  PROVIDER_DEFAULTS,
  PROVIDER_LABELS,
} from "@/lib/ai/providers";
import { useMemo, useState } from "react";

export type AiSettingsView = {
  config: {
    provider: AiProvider;
    preset?: OpenAiPreset;
    baseUrl?: string;
    model: string;
    fallbackModel?: string;
    maxImages: number;
    apiKeyHint?: string;
  } | null;
  envFallback: boolean;
};

type ListedModel = { id: string; vision?: boolean; free?: boolean };
type Status = { kind: "ok" | "error"; message: string } | null;

const selectClass =
  "text-ink-900 bg-soft-cloud focus-visible:border-ink-900 h-11 w-full rounded-md border border-transparent px-6 text-sm transition-colors outline-none focus-visible:bg-white";

function describeActive(view: AiSettingsView) {
  const c = view.config;
  if (c?.apiKeyHint) {
    const host =
      c.provider === "openai"
        ? OPENAI_PRESETS[c.preset ?? "custom"].label
        : PROVIDER_LABELS[c.provider];
    return `In use: ${host} · ${c.model}${c.fallbackModel ? ` (fallback ${c.fallbackModel})` : ""}`;
  }
  if (view.envFallback)
    return "In use: Google Gemini from the Netlify environment (GEMINI_API_KEY).";
  return "AI auto-fill is off - no provider is set up yet.";
}

async function postJson(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.message ?? `Request failed (${res.status})`);
  return json.data;
}

/**
 * Settings → AI: which provider/model the product auto-fill uses. The key is
 * write-only - the server only ever sends back a "••••abcd" hint.
 */
export function AiSettingsPanel({ initial }: { initial: AiSettingsView }) {
  const start = initial.config;
  const [view, setView] = useState(initial);
  const [provider, setProvider] = useState<AiProvider>(start?.provider ?? "gemini");
  const [preset, setPreset] = useState<OpenAiPreset>(start?.preset ?? "groq");
  const [baseUrl, setBaseUrl] = useState(start?.baseUrl ?? OPENAI_PRESETS.groq.baseUrl);
  const [model, setModel] = useState(start?.model ?? PROVIDER_DEFAULTS.gemini.model);
  const [fallbackModel, setFallbackModel] = useState(
    start?.fallbackModel ?? (start ? "" : PROVIDER_DEFAULTS.gemini.fallbackModel),
  );
  const [maxImages, setMaxImages] = useState(start?.maxImages ?? MAX_AI_IMAGES);
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<ListedModel[] | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<"models" | "test" | "save" | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [confirm, setConfirm] = useState<"save" | "remove" | null>(null);

  const effectiveBaseUrl = provider === "openai" ? baseUrl.trim() : undefined;
  const saved = view.config;
  const sameEndpoint =
    saved?.provider === provider && (saved?.baseUrl ?? "") === (effectiveBaseUrl ?? "");
  const savedHint = sameEndpoint ? saved?.apiKeyHint : undefined;
  const keysUrl =
    provider === "openai" ? OPENAI_PRESETS[preset].keysUrl : PROVIDER_DEFAULTS[provider].keysUrl;

  function chooseProvider(next: AiProvider) {
    setProvider(next);
    setModels(null);
    setStatus(null);
    const reuse = saved?.provider === next;
    setModel(reuse ? saved.model : PROVIDER_DEFAULTS[next].model);
    setFallbackModel(reuse ? (saved.fallbackModel ?? "") : PROVIDER_DEFAULTS[next].fallbackModel);
    if (next === "openai") choosePreset(reuse && saved.preset ? saved.preset : "groq");
    else setMaxImages(MAX_AI_IMAGES);
  }

  function choosePreset(next: OpenAiPreset) {
    setPreset(next);
    setModels(null);
    const p = OPENAI_PRESETS[next];
    if (p.baseUrl) setBaseUrl(p.baseUrl);
    else if (saved?.preset !== "custom") setBaseUrl("");
    setMaxImages(p.maxImages);
  }

  const connection = () => ({
    provider,
    baseUrl: effectiveBaseUrl || undefined,
    apiKey: apiKey.trim() || undefined,
  });

  async function loadModels() {
    setBusy("models");
    setStatus(null);
    try {
      setModels(await postJson("/api/admin/ai/models", connection()));
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : "Couldn't load models",
      });
    } finally {
      setBusy(null);
    }
  }

  async function runTest() {
    setBusy("test");
    setStatus(null);
    try {
      const result = await postJson("/api/admin/ai/test", {
        ...connection(),
        model: model.trim(),
        fallbackModel: fallbackModel.trim() || undefined,
      });
      setStatus({
        kind: "ok",
        message: `Worked - ${result.model} answered in ${(result.ms / 1000).toFixed(1)}s ("${result.title}").`,
      });
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Test failed" });
    } finally {
      setBusy(null);
    }
  }

  async function save(removeKey = false) {
    setBusy("save");
    setStatus(null);
    setConfirm(null);
    try {
      const next = await postJson(
        "/api/admin/ai/config",
        {
          provider,
          preset: provider === "openai" ? preset : undefined,
          baseUrl: effectiveBaseUrl || undefined,
          model: model.trim(),
          fallbackModel: fallbackModel.trim() || undefined,
          maxImages,
          apiKey: removeKey ? undefined : apiKey.trim() || undefined,
          removeKey: removeKey || undefined,
        },
        "PUT",
      );
      setView(next);
      setApiKey("");
      setStatus({ kind: "ok", message: removeKey ? "Key removed." : "AI settings saved." });
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setBusy(null);
    }
  }

  const shownModels = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (models ?? []).filter((m) => !q || m.id.toLowerCase().includes(q)).slice(0, 40);
  }, [models, filter]);

  const keyWillBeDropped = Boolean(saved?.apiKeyHint) && !sameEndpoint && !apiKey.trim();

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body-sm text-charcoal">{describeActive(view)}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="aiProvider">Provider</Label>
          <select
            id="aiProvider"
            value={provider}
            onChange={(e) => chooseProvider(e.target.value as AiProvider)}
            className={selectClass}
          >
            {AI_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {PROVIDER_LABELS[p]}
              </option>
            ))}
          </select>
        </div>

        {provider === "openai" && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="aiPreset">Service</Label>
            <select
              id="aiPreset"
              value={preset}
              onChange={(e) => choosePreset(e.target.value as OpenAiPreset)}
              className={selectClass}
            >
              {OPENAI_PRESET_KEYS.map((p) => (
                <option key={p} value={p}>
                  {OPENAI_PRESETS[p].label}
                </option>
              ))}
            </select>
          </div>
        )}

        {provider === "openai" && (
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="aiBaseUrl">Base URL</Label>
            <Input
              id="aiBaseUrl"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://…/v1"
              readOnly={preset !== "custom"}
            />
          </div>
        )}

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="aiApiKey">API key</Label>
            {keysUrl && (
              <a
                href={keysUrl}
                target="_blank"
                rel="noreferrer"
                className="text-caption-md text-ink-900 underline underline-offset-2"
              >
                Get a key
              </a>
            )}
          </div>
          <Input
            id="aiApiKey"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              savedHint ? `Saved (${savedHint}) - leave blank to keep` : "Paste the API key"
            }
          />
          {keyWillBeDropped && (
            <p className="text-caption-sm text-ink-900 bg-amber-50 px-2 py-1">
              The saved key belongs to the previous provider and will be removed on save - paste
              this provider&apos;s key.
            </p>
          )}
          {savedHint && (
            <button
              type="button"
              onClick={() => setConfirm("remove")}
              className="text-caption-md text-mute hover:text-sale-700 w-fit"
            >
              Remove saved key
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadModels}
            loading={busy === "models"}
            disabled={busy !== null}
          >
            Load models
          </Button>
          <span className="text-caption-sm text-mute">
            Lists the models this key can use. The model must accept images.
          </span>
        </div>

        {models && (
          <div className="border-hairline-soft flex flex-col gap-2 border p-3">
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={`Filter ${models.length} models (e.g. vision, flash, free)`}
              aria-label="Filter models"
            />
            <ul className="max-h-64 overflow-y-auto">
              {shownModels.map((m) => (
                <li
                  key={m.id}
                  className="border-hairline-soft flex items-center gap-2 border-b py-1.5 last:border-0"
                >
                  <span className="text-body-sm text-ink-900 min-w-0 flex-1 truncate" title={m.id}>
                    {m.id}
                  </span>
                  {m.free && (
                    <span className="bg-soft-cloud text-caption-sm rounded-pill px-2">free</span>
                  )}
                  {m.vision === true && (
                    <span className="bg-soft-cloud text-caption-sm rounded-pill px-2">images</span>
                  )}
                  {m.vision === false && (
                    <span className="text-caption-sm text-sale-700">no images</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setModel(m.id)}
                    className="text-caption-md text-ink-900 underline underline-offset-2"
                  >
                    Main
                  </button>
                  <button
                    type="button"
                    onClick={() => setFallbackModel(m.id)}
                    className="text-caption-md text-ink-900 underline underline-offset-2"
                  >
                    Fallback
                  </button>
                </li>
              ))}
              {shownModels.length === 0 && (
                <li className="text-caption-md text-mute py-2">No models match.</li>
              )}
            </ul>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_8rem]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="aiModel">Main model</Label>
            <Input id="aiModel" value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="aiFallback">Fallback model (optional)</Label>
            <Input
              id="aiFallback"
              value={fallbackModel}
              onChange={(e) => setFallbackModel(e.target.value)}
              placeholder="Used when the main one is busy"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="aiMaxImages">Max photos</Label>
            <Input
              id="aiMaxImages"
              type="number"
              min={1}
              max={MAX_AI_IMAGES}
              value={maxImages}
              onChange={(e) =>
                setMaxImages(Math.min(MAX_AI_IMAGES, Math.max(1, Number(e.target.value) || 1)))
              }
            />
          </div>
        </div>
      </div>

      {status && (
        <p
          role="status"
          className={`text-body-sm rounded-none border px-3 py-2 ${
            status.kind === "ok"
              ? "border-success text-success bg-white"
              : "border-sale-500 bg-sale-50 text-sale-700"
          }`}
        >
          {status.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={runTest}
          loading={busy === "test"}
          disabled={busy !== null || !model.trim()}
        >
          Test
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => setConfirm("save")}
          loading={busy === "save"}
          disabled={busy !== null || !model.trim()}
        >
          Save AI settings
        </Button>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "remove" ? "Remove the saved key?" : "Save AI settings?"}
            </DialogTitle>
            <DialogDescription>
              {confirm === "remove"
                ? "AI auto-fill will stop using this provider until a key is added again."
                : "Product auto-fill will use these settings from now on. Tip: run Test first."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Back
            </Button>
            <Button
              variant={confirm === "remove" ? "destructive" : "primary"}
              onClick={() => save(confirm === "remove")}
            >
              {confirm === "remove" ? "Remove key" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
