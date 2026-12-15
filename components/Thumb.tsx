"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import type { Clip } from "@/lib/types";
import { PLATFORM_SHORT, PLATFORMS } from "@/lib/types";
import { hasChannelData } from "@/lib/stats";
import { formatDuration } from "@/lib/format";

/**
 * Clip thumbnail with a clean placeholder when there is no image or the image fails to load.
 */
export function Thumb({
  clip,
  className = "",
  compact = false,
}: {
  clip: Clip;
  className?: string;
  compact?: boolean;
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

      {compact ? null : (
        <>
          <div className="absolute left-3 top-3 flex gap-2">
            {PLATFORMS.filter((platform) => hasChannelData(clip.stats[platform])).map((platform) => (
              <span
                key={platform}
                className="rounded-full border border-line bg-ink/90 px-2 py-[5px] text-[9px] uppercase tracking-[0.12em] text-soft"
              >
                {PLATFORM_SHORT[platform]}
              </span>
            ))}
          </div>
          <div className="tnum absolute right-3 top-3 rounded-full border border-line bg-ink/90 px-2 py-[5px] text-[9px] uppercase tracking-[0.1em] text-muted">
            {formatDuration(clip.duration)}
          </div>
        </>
      )}
    </div>
  );
}
