import { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import type { Media } from "@/lib/scheduler";
import { cn } from "@/lib/utils";

interface MediaLightboxProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  media: Media | null;
  initialIndex?: number;
}

/**
 * Full-size viewer for a post's visual (image, multi-image carousel, or video).
 * Uses z-[60] so it stacks cleanly above PostComposer's Sheet (z-50).
 */
export function MediaLightbox({ open, onOpenChange, media, initialIndex = 0 }: MediaLightboxProps) {
  const images = media?.images ?? [];
  const video = media?.video;
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (open) {
      const clamped = images.length > 0 ? Math.max(0, Math.min(images.length - 1, initialIndex)) : 0;
      setIndex(clamped);
    }
  }, [open, initialIndex, images.length]);

  useEffect(() => {
    if (!open || video || images.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => Math.min(images.length - 1, i + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, video, images.length]);

  const currentSrc = video || images[index] || null;
  const hasPrev = !video && index > 0;
  const hasNext = !video && index < images.length - 1;

  return (
    <DialogPrimitive.Root open={open && !!currentSrc} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-8 focus:outline-none"
          onClick={(e) => {
            if (e.target === e.currentTarget) onOpenChange(false);
          }}
        >
          <DialogPrimitive.Title className="sr-only">
            {video ? "Video preview" : `Visual preview${images.length > 1 ? ` (${index + 1} of ${images.length})` : ""}`}
          </DialogPrimitive.Title>

          {/* Top-right controls */}
          <div className="fixed right-4 top-4 z-10 flex items-center gap-2">
            {!video && images.length > 1 && (
              <span className="rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium tabular-nums text-white backdrop-blur-sm">
                {index + 1} / {images.length}
              </span>
            )}
            {currentSrc && (
              <a
                href={currentSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Open original in new tab"
                title="Open original in new tab"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
            <DialogPrimitive.Close
              className="grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Close visual preview"
              title="Close (Esc)"
            >
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>

          {/* Prev / Next for carousels */}
          {hasPrev && (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="fixed left-4 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Previous image"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(images.length - 1, i + 1))}
              className="fixed right-4 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Next image"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}

          {/* Media */}
          {video ? (
            <video
              key={video}
              src={video}
              controls
              autoPlay
              playsInline
              className="max-h-[85vh] max-w-[90vw] rounded-lg bg-black shadow-2xl"
            />
          ) : currentSrc ? (
            <img
              key={currentSrc}
              src={currentSrc}
              alt=""
              className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain shadow-2xl select-none"
            />
          ) : null}

          {/* Bottom dots for multi-image posts */}
          {!video && images.length > 1 && (
            <div className="fixed bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 backdrop-blur-sm">
              {images.slice(0, 20).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`View image ${i + 1}`}
                  className="grid h-6 w-6 place-items-center"
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full transition-colors",
                      i === index ? "bg-white" : "bg-white/40 hover:bg-white/70",
                    )}
                  />
                </button>
              ))}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
