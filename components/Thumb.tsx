"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import type { Clip } from "@/lib/types";
import { PLATFORM_SHORT, PLATFORMS } from "@/lib/types";
import { hasChannelData } from "@/lib/stats";
import { formatDuration } from "@/lib/format";

/**
 * Clip thumbnail with a clean placeholder when there is no image or the image fails to load.
 * With `playable` (clip has a video_url) a play button sits over the image; it shows on hover,
 * on keyboard focus and always on touch screens.
 */
export function Thumb({
  clip,
  className = "",
  compact = false,
  playable = false,
  onPlay,
}: {
  clip: Clip;
  className?: string;
  compact?: boolean;
  playable?: boolean;
  onPlay?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const src = clip.thumbnail_url;
  const showImage = Boolean(src) && !failed;

  return (
    <div className={`relative aspect-[16/9] w-full overflow-hidden bg-[#0e0e12] ${className}`}>
      {showImage ? (
        <img
          src={src as string}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
          <svg
            width={compact ? 20 : 26}
            height={compact ? 20 : 26}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#3a3a44"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="M10 9.5v5l4-2.5-4-2.5z" fill="#3a3a44" stroke="none" />
          </svg>
          {compact ? null : <span className="label text-[9px]">No thumbnail yet</span>}
        </div>
      )}

      {playable && !compact ? (
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Play video: ${clip.hook}`}
          className="group/play absolute inset-0 flex cursor-pointer items-center justify-center bg-black/0 transition-colors hover:bg-black/25 focus-visible:bg-black/25"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-lime text-ink shadow-[0_4px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover/play:scale-105 md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible/play:opacity-100">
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
