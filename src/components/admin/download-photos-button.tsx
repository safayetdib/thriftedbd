"use client";

import { Button } from "@/components/ui/button";
import { exportProductPhotos } from "@/lib/image/export";
import { CheckIcon, DownloadSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { useState } from "react";

type Status = { kind: "done" | "error"; message: string } | null;

/**
 * Saves a product's photos as JPGs (for Facebook/Instagram) into a folder named
 * after the product. `compact` renders an icon button for table rows.
 */
export function DownloadPhotosButton({
  title,
  urls,
  compact = false,
}: {
  title: string;
  urls: string[];
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  async function handleClick() {
    setBusy(true);
    setStatus(null);
    try {
      const result = await exportProductPhotos(title, urls);
      if (result) {
        setStatus({
          kind: "done",
          message:
            result.mode === "folder"
              ? `Saved ${result.count} JPG${result.count === 1 ? "" : "s"} to "${result.folder}"`
              : `Downloaded "${result.folder}.zip" - unzip it to get the folder`,
        });
      }
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Download failed" });
    } finally {
      setBusy(false);
    }
  }

  if (urls.length === 0) return null;

  const label = "Download photos as JPG for Facebook/Instagram";

  if (compact) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        onClick={handleClick}
        loading={busy}
        aria-label={status?.message ?? label}
        title={status?.message ?? label}
      >
        {status?.kind === "done" ? (
          <CheckIcon size={14} />
        ) : status?.kind === "error" ? (
          <WarningIcon size={14} className="text-sale-700" />
        ) : (
          <DownloadSimpleIcon size={14} />
        )}
      </Button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="outline" size="sm" onClick={handleClick} loading={busy}>
        <DownloadSimpleIcon size={16} />
        Photos as JPG
      </Button>
      {status && (
        <p
          role="status"
          className={`text-caption-sm ${status.kind === "error" ? "text-sale-700" : "text-mute"}`}
        >
          {status.message}
        </p>
      )}
    </div>
  );
}
