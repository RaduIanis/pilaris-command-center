"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import type { Clip } from "@/lib/types";
import { PLATFORM_SHORT, PLATFORMS } from "@/lib/types";
import { hasChannelData } from "@/lib/stats";
import { formatDuration } from "@/lib/format";
import { resolveThumbSources, type ResolvedMedia } from "@/lib/media";

/**
 * Clip thumbnail with an ordered source chain (manifest thumb, stored
 * thumbnail, YouTube hqdefault, branded placeholder): a failed image
 * advances to the next source instead of leaving a broken img, and the
 * placeholder data URI always loads. `media` is the clip's manifest match
 * (see lib/media.ts); null before the manifest loads or when unmatched.
 *
 * With `playable` a play button covers the image (hover/focus on desktop,
 * always visible on touch screens and in compact rows). The container is
 * 16/9 by default; pass `className` with an aspect utility for a taller
 * frame (the clips grid uses a portrait crop for the 9:16 media thumbs).
 */
export function Thumb({
  clip,
  media = null,
  className = "",
  compact = false,
  playable = false,
  onPlay,
}: {
  clip: Clip;
  media?: ResolvedMedia | null;
  className?: string;
  compact?: boolean;
  playable?: boolean;
  onPlay?: () => void;
}) {
  const sources = resolveThumbSources(clip, media);
  const sourcesKey = sources.join("\n");
  const [index, setIndex] = useState(0);

  // The manifest lands after first paint and can change the best source;
  // restart the chain whenever the ordered sources change.
  useEffect(() => {
    setIndex(0);
  }, [sourcesKey]);

  const src = sources[Math.min(index, sources.length - 1)] ?? sources[0] as string;

  return (
    <div
      data-clip-thumb={clip.id}
      className={`relative w-full overflow-hidden bg-[#0e0e12] ${className || "aspect-[16/9]"}`}
    >
      <img
        key={`${clip.id}:${src}`}
        src={src}
        alt=""
        loading="lazy"
        onError={() => {
          setIndex((current) => (current < sources.length - 1 ? current + 1 : current));
        }}
        className="h-full w-full object-cover object-center"
      />

      {playable && onPlay ? (
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Play video: ${clip.hook}`}
          className="group/play absolute inset-0 flex cursor-pointer items-center justify-center bg-black/0 transition-colors hover:bg-black/25 focus-visible:bg-black/25"
        >
          <span
            className={`flex items-center justify-center rounded-full bg-lime text-ink shadow-[0_4px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover/play:scale-105 ${
              compact
                ? "h-9 w-9"
                : "h-12 w-12 md:opacity-0 md:group-hover/play:opacity-100 md:group-focus-visible/play:opacity-100"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.5 2.5l9 5.5-9 5.5z" fill="currentColor" />
            </svg>
          </span>
        </button>
      ) : null}

      {compact ? null : (
        <>
          <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
            {PLATFORMS.filter((platform) => hasChannelData(clip.stats[platform])).map((platform) => (
              <span
                key={platform}
                className="rounded-full border border-line bg-ink/90 px-2 py-[5px] text-[9px] uppercase tracking-[0.12em] text-soft"
              >
                {PLATFORM_SHORT[platform]}
              </span>
            ))}
          </div>
          <div className="tnum pointer-events-none absolute right-3 top-3 rounded-full border border-line bg-ink/90 px-2 py-[5px] text-[9px] uppercase tracking-[0.1em] text-muted">
            {formatDuration(clip.duration)}
          </div>
        </>
      )}
    </div>
  );
}
