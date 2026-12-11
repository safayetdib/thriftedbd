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
import { type BoxSize, FREE_HANDLES, type FreeHandle, resizeFreeBox } from "@/lib/image/free-crop";
import {
  type CropArea,
  DEFAULT_EDITS,
  decodeImage,
  formatKb,
  ImageProcessingError,
  type RenderedImage,
  renderWebp,
  toWebpFile,
} from "@/lib/image/webp";
import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import Cropper from "react-easy-crop";

export type AspectKey = "3:4" | "1:1" | "4:3" | "original" | "free";

/** Everything needed to reopen the editor exactly where the admin left it. */
export type EditorState = {
  aspect: AspectKey;
  position: { x: number; y: number };
  zoom: number;
  quarterTurns: number;
  straighten: number;
  maxEdge: number;
  quality: number;
  area?: CropArea;
  /** Free mode's crop box (on-screen px), set by dragging its edges/corners. */
  freeSize?: BoxSize;
};

export function initialEditorState(aspect: AspectKey): EditorState {
  return {
    aspect,
    position: { x: 0, y: 0 },
    zoom: 1,
    quarterTurns: 0,
    straighten: 0,
    maxEdge: DEFAULT_EDITS.maxEdge,
    quality: DEFAULT_EDITS.quality,
  };
}

const ASPECTS: { key: AspectKey; label: string; ratio?: number }[] = [
  { key: "3:4", label: "3:4", ratio: 3 / 4 },
  { key: "1:1", label: "1:1", ratio: 1 },
  { key: "4:3", label: "4:3", ratio: 4 / 3 },
  { key: "original", label: "Original" },
  { key: "free", label: "Free" },
];

// Where each free-crop handle sits on the box, and its resize cursor.
const HANDLE_CLASS: Record<FreeHandle, string> = {
  n: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
  s: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
  e: "top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  w: "top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  ne: "top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  nw: "top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
  sw: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
};
const HANDLE_NAME: Record<FreeHandle, string> = {
  n: "top edge",
  s: "bottom edge",
  e: "right edge",
  w: "left edge",
  ne: "top-right corner",
  nw: "top-left corner",
  se: "bottom-right corner",
  sw: "bottom-left corner",
};
const KEY_STEP = 4;
const MAX_EDGES = [1200, 1600, 2000];

const rotationOf = (s: EditorState) => s.quarterTurns * 90 + s.straighten;

/** Small pill toggle group - the editor's only "select" control. */
function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-caption-sm text-mute">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            onClick={() => onChange(option.value)}
            className={`rounded-pill text-caption-md border px-3 py-1.5 transition-colors ${
              option.value === value
                ? "border-ink-900 bg-ink-900 text-white"
                : "border-hairline text-ink-900 hover:border-ink-900 bg-white"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ImageEditorDialog({
  source,
  initialState,
  maxBytes,
  onApply,
  onClose,
}: {
  /** The original file - edits always start from it, so quality never compounds. */
  source: File | null;
  initialState: EditorState;
  maxBytes: number;
  onApply: (result: { file: File; state: EditorState }) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState(initialState);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [preview, setPreview] = useState<RenderedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  // Free crop: the cropper's current box, the photo's size at zoom 1, and the drag in progress.
  const [boxSize, setBoxSize] = useState<BoxSize | null>(null);
  const [mediaSize, setMediaSize] = useState<BoxSize | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: FreeHandle; x: number; y: number; start: BoxSize } | null>(null);

  // The cropper's object URL is created alongside the decode (not in useMemo) so
  // each cleanup revokes only its own URL - StrictMode's double-run otherwise
  // revokes the URL the cropper is still showing.
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    let decoded: ImageBitmap | null = null;
    let url: string | null = null;
    decodeImage(source)
      .then((bmp) => {
        decoded = bmp;
        if (cancelled) return bmp.close();
        url = URL.createObjectURL(source);
        setSourceUrl(url);
        setBitmap(bmp);
      })
      .catch((err) => !cancelled && setError(`This photo ${err.message}`));
    return () => {
      cancelled = true;
      decoded?.close();
      if (url) URL.revokeObjectURL(url);
      setBitmap(null);
      setSourceUrl(null);
    };
  }, [source]);

  const update = (patch: Partial<EditorState>) => setState((s) => ({ ...s, ...patch }));

  // Live output preview, debounced so dragging the crop doesn't re-encode every frame.
  const { area, quarterTurns, straighten, maxEdge, quality } = state;
  useEffect(() => {
    if (!bitmap || !area) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setRendering(true);
      try {
        const rendered = await renderWebp(
          bitmap,
          { crop: area, rotation: quarterTurns * 90 + straighten, maxEdge, quality },
          maxBytes,
        );
        if (!cancelled) {
          setPreview(rendered);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null);
          setError(
            err instanceof ImageProcessingError ? `This crop ${err.message}` : "Processing failed",
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bitmap, area, quarterTurns, straighten, maxEdge, quality, maxBytes]);

  const rotation = rotationOf(state);
  const aspectRatio = useMemo(() => {
    const fixed = ASPECTS.find((a) => a.key === state.aspect)?.ratio;
    if (fixed) return fixed;
    if (!bitmap) return 3 / 4;
    const sideways = Math.abs(state.quarterTurns) % 2 === 1;
    return sideways ? bitmap.height / bitmap.width : bitmap.width / bitmap.height;
  }, [state.aspect, state.quarterTurns, bitmap]);

  const isFree = state.aspect === "free";
  const freeBox = isFree ? (state.freeSize ?? boxSize) : null;

  // The free box can grow to the visible photo, but never past the frame.
  function freeBounds(): BoxSize {
    const frame = containerRef.current?.getBoundingClientRect();
    const sideways = Math.abs(state.quarterTurns) % 2 === 1;
    const media = mediaSize
      ? {
          width: (sideways ? mediaSize.height : mediaSize.width) * state.zoom,
          height: (sideways ? mediaSize.width : mediaSize.height) * state.zoom,
        }
      : { width: Infinity, height: Infinity };
    return {
      width: Math.min(frame?.width ?? Infinity, media.width),
      height: Math.min(frame?.height ?? Infinity, media.height),
    };
  }

  function resizeBy(handle: FreeHandle, start: BoxSize, dx: number, dy: number) {
    update({ freeSize: resizeFreeBox(start, handle, dx, dy, freeBounds()) });
  }

  function onHandleKey(handle: FreeHandle, e: React.KeyboardEvent) {
    if (!freeBox) return;
    const step = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    }[e.key];
    if (!step) return;
    e.preventDefault();
    resizeBy(handle, freeBox, step[0], step[1]);
  }

  function apply() {
    if (!preview || !source) return;
    onApply({ file: toWebpFile(preview.blob, source.name), state });
  }

  const lowered = preview && preview.quality < state.quality - 1e-9;

  return (
    <Dialog open={source !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Edit image</DialogTitle>
          <DialogDescription>
            Crop, rotate and resize. The photo is saved as WebP under {formatKb(maxBytes)}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[1fr_15rem]">
          <div ref={containerRef} className="bg-ink-900 relative h-72 sm:h-96">
            {sourceUrl && (
              <Cropper
                image={sourceUrl}
                crop={state.position}
                zoom={state.zoom}
                rotation={rotation}
                aspect={aspectRatio}
                cropSize={isFree ? state.freeSize : undefined}
                minZoom={1}
                maxZoom={4}
                onCropChange={(position) => update({ position })}
                onZoomChange={(zoom) => update({ zoom })}
                onCropComplete={(_, area) => update({ area })}
                onCropSizeChange={setBoxSize}
                onMediaLoaded={({ width, height }) => setMediaSize({ width, height })}
              />
            )}
            {sourceUrl && freeBox && (
              // Drag handles over the cropper's centred box; the photo still pans and zooms.
              <div
                className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
                style={{ width: freeBox.width, height: freeBox.height }}
              >
                {FREE_HANDLES.map((handle) => (
                  <button
                    key={handle}
                    type="button"
                    aria-label={`Resize crop from the ${HANDLE_NAME[handle]}`}
                    className={`border-ink-900 pointer-events-auto absolute size-4 touch-none border-2 bg-white focus-visible:outline-2 focus-visible:outline-white ${HANDLE_CLASS[handle]}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = { handle, x: e.clientX, y: e.clientY, start: freeBox };
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (d) resizeBy(d.handle, d.start, e.clientX - d.x, e.clientY - d.y);
                    }}
                    onPointerUp={() => (drag.current = null)}
                    onPointerCancel={() => (drag.current = null)}
                    onKeyDown={(e) => onHandleKey(handle, e)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <Segmented
              label="Crop"
              options={ASPECTS.map((a) => ({ value: a.key, label: a.label }))}
              value={state.aspect}
              onChange={(aspect) => update({ aspect, position: { x: 0, y: 0 }, zoom: 1 })}
            />

            <label className="flex flex-col gap-1.5">
              <span className="text-caption-sm text-mute">Zoom</span>
              <input
                type="range"
                min={1}
                max={4}
                step={0.01}
                value={state.zoom}
                onChange={(e) => update({ zoom: Number(e.target.value) })}
                className="accent-ink-900"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-caption-sm text-mute">Rotate</span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Rotate left"
                  onClick={() => update({ quarterTurns: (state.quarterTurns + 3) % 4 })}
                >
                  <ArrowCounterClockwiseIcon />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Rotate right"
                  onClick={() => update({ quarterTurns: (state.quarterTurns + 1) % 4 })}
                >
                  <ArrowClockwiseIcon />
                </Button>
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-caption-sm text-mute">Straighten ({state.straighten}°)</span>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={state.straighten}
                onChange={(e) => update({ straighten: Number(e.target.value) })}
                className="accent-ink-900"
              />
            </label>

            <Segmented
              label="Max size"
              options={MAX_EDGES.map((px) => ({ value: px, label: `${px}px` }))}
              value={state.maxEdge}
              onChange={(maxEdge) => update({ maxEdge })}
            />

            <label className="flex flex-col gap-1.5">
              <span className="text-caption-sm text-mute">
                Quality ({Math.round(state.quality * 100)}%)
              </span>
              <input
                type="range"
                min={0.5}
                max={0.95}
                step={0.01}
                value={state.quality}
                onChange={(e) => update({ quality: Number(e.target.value) })}
                className="accent-ink-900"
              />
            </label>

            <p role="status" className="text-body-sm text-charcoal min-h-10">
              {error ? (
                <span className="text-sale-700">{error}</span>
              ) : preview ? (
                <>
                  {rendering ? "Updating… " : ""}
                  WebP · {preview.width}×{preview.height} · {formatKb(preview.blob.size)}
                  {lowered && (
                    <span className="text-mute block">
                      Quality lowered to {Math.round(preview.quality * 100)}% to fit{" "}
                      {formatKb(maxBytes)}
                    </span>
                  )}
                </>
              ) : (
                "Preparing preview…"
              )}
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setState(initialEditorState(state.aspect))}
          >
            Reset
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={apply} disabled={!preview || rendering}>
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
