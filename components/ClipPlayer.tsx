"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef } from "react";
import type { Clip } from "@/lib/types";
import { resolvePosterUrl, resolvePreview, type ResolvedMedia } from "@/lib/media";

function embedLabel(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    host = "";
  }
  if (host.includes("youtube.com") || host.includes("youtu.be")) return "Open on YouTube";
  if (host.includes("tiktok.com")) return "Open on TikTok";
  if (host.includes("instagram.com")) return "Open on Instagram";
  return "Open video";
}

/**
 * Lightbox preview for a clip, 9:16 frame matching the vertical media.
 * Manifest/stored MP4s play in a native <video> (controls, autoplay,
 * muted, playsinline, loop, thumb as poster); YouTube-only clips embed
 * the Short; anything else just shows the thumb large. Closes on X,
 * backdrop or Esc. Nothing here navigates the page.
 */
export function ClipPlayer({
  clip,
  media = null,
  onClose,
}: {
  clip: Clip;
  media?: ResolvedMedia | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const preview = resolvePreview(clip, media);
  const poster = resolvePosterUrl(clip, media);
  const external = clip.video_embed_url ?? clip.url;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Video: ${clip.hook}`}
      data-clip-player={clip.id}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-full w-full max-w-[400px] flex-col items-center"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close video"
          className="absolute -top-11 right-0 flex h-9 w-9 items-center justify-center rounded-full border border-[#33333d] bg-panel text-soft transition-colors hover:border-lime/50 hover:text-lime"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>

        {preview?.kind === "video" ? (
          <video
            key={clip.id}
            ref={(element) => {
              // React's muted prop does not reliably set the muted IDL
              // attribute before autoplay decides; set it directly.
              if (element) element.muted = true;
            }}
            src={preview.url}
            poster={poster}
            controls
            autoPlay
            muted
            playsInline
            loop
            preload="auto"
            className="aspect-[9/16] max-h-[78dvh] w-full rounded-panel border border-line bg-black object-contain"
          />
        ) : preview?.kind === "youtube" ? (
          <iframe
            key={clip.id}
            src={`${preview.url}?autoplay=1&rel=0`}
            title={clip.hook}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="aspect-[9/16] max-h-[78dvh] w-full rounded-panel border border-line bg-black"
          />
        ) : (
          <img
            src={poster}
            alt=""
            className="aspect-[9/16] max-h-[78dvh] w-full rounded-panel border border-line bg-black object-cover"
          />
        )}

        <div className="mt-3 w-full text-center">
          <p className="line-clamp-2 text-[13px] leading-snug text-soft">{clip.hook}</p>
          {external ? (
            <div className="mt-2 flex justify-center">
              <a
                href={external}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-line px-3 py-[6px] text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:border-lime/50 hover:text-lime"
              >
                {embedLabel(external)} ↗
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
