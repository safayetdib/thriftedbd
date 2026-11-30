"use client";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { composeFacebookPost, composeInstagramPost } from "@/lib/listing-copy";
import { SUPPORT_PHONE } from "@/lib/support-contact";
import { CheckIcon, CopyIcon, PencilSimpleIcon, SparkleIcon } from "@phosphor-icons/react";
import { useState } from "react";

export type SocialPost = {
  facebookBody: string;
  instagramCaption: string;
  hashtags: string[];
  generatedAt?: string;
};

export type ListingFacts = {
  title: string;
  price?: number;
  compareAtPrice?: number;
  size?: string;
  condition?: string;
  url?: string;
};

type Channel = "facebook" | "instagram";

/**
 * Side panel with ready-to-paste Facebook/Instagram posts. Only the AI-written
 * body, caption and hashtags are stored; price, size, delivery, payment terms
 * and contact are composed live from the form so posts are always current.
 */
export function SocialPostPanel({
  post,
  onChange,
  facts,
  deliveryFee,
  onGenerate,
  generating,
  canGenerate,
}: {
  post: SocialPost | null;
  onChange: (post: SocialPost) => void;
  facts: ListingFacts;
  deliveryFee: number;
  onGenerate: () => void;
  generating: boolean;
  canGenerate: boolean;
}) {
  const [channel, setChannel] = useState<Channel>("facebook");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<Channel | null>(null);

  const shared = { ...facts, deliveryFee, phone: SUPPORT_PHONE.display };
  const text = post
    ? channel === "facebook"
      ? composeFacebookPost({ ...shared, body: post.facebookBody, hashtags: post.hashtags })
      : composeInstagramPost({ ...shared, caption: post.instagramCaption, hashtags: post.hashtags })
    : "";

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(channel);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <aside className="border-hairline flex flex-col gap-4 rounded-none border bg-white p-5 lg:sticky lg:top-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-eyebrow text-caption-sm text-mute">Social post</h2>
        {post && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-3"
            onClick={onGenerate}
            loading={generating}
            disabled={!canGenerate}
          >
            <SparkleIcon size={14} />
            Regenerate
          </Button>
        )}
      </div>

      {!post ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-body-sm text-charcoal">
            Facebook and Instagram post text is written together with the AI auto-fill and saved
            with the product, so you can copy it any time.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onGenerate}
            loading={generating}
            disabled={!canGenerate}
          >
            <SparkleIcon size={16} />
            Generate with AI
          </Button>
          {!canGenerate && <p className="text-caption-sm text-mute">Add photos first.</p>}
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Platform" className="flex gap-1.5">
            {(["facebook", "instagram"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={channel === c}
                onClick={() => setChannel(c)}
                className={`rounded-pill text-caption-md border px-3 py-1.5 transition-colors ${
                  channel === c
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-hairline text-ink-900 hover:border-ink-900 bg-white"
                }`}
              >
                {c === "facebook" ? "Facebook" : "Instagram"}
              </button>
            ))}
          </div>

          {editing ? (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-caption-sm text-mute">
                  {channel === "facebook" ? "Post text (AI part)" : "Caption (AI part)"}
                </span>
                <Textarea
                  rows={6}
                  value={channel === "facebook" ? post.facebookBody : post.instagramCaption}
                  onChange={(e) =>
                    onChange(
                      channel === "facebook"
                        ? { ...post, facebookBody: e.target.value }
                        : { ...post, instagramCaption: e.target.value },
                    )
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-caption-sm text-mute">Hashtags (space-separated)</span>
                <Textarea
                  rows={3}
                  value={post.hashtags.join(" ")}
                  onChange={(e) =>
                    onChange({
                      ...post,
                      hashtags: e.target.value.split(/\s+/).filter(Boolean),
                    })
                  }
                />
              </label>
              <p className="text-caption-sm text-mute">
                Price, size, delivery, payment and contact lines are added automatically.
              </p>
            </div>
          ) : (
            <pre className="bg-soft-cloud text-body-sm text-charcoal max-h-[60vh] overflow-y-auto p-3 font-sans whitespace-pre-wrap">
              {text}
            </pre>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={copy} disabled={editing}>
              {copied === channel ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
              {copied === channel ? "Copied" : "Copy"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(!editing)}>
              <PencilSimpleIcon size={16} />
              {editing ? "Done" : "Edit"}
            </Button>
          </div>
          {!facts.url && (
            <p className="text-caption-sm text-mute">
              The product link is added once the product is saved.
            </p>
          )}
          <p className="text-caption-sm text-mute">Saved with the product when you save.</p>
        </>
      )}
    </aside>
  );
}
