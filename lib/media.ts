import type { Clip } from "./types";

/**
 * Real media hosting on stats.sneaky.cv (manifest at /media.json):
 *
 *   { "base": "https://stats.sneaky.cv/media/",
 *     "clips": [{ "keys": ["aternos slept at midnight"],
 *                 "video": "n17.mp4", "thumb": "n17.jpg" }, ...] }
 *
 * Thumbs are 540px-wide 9:16 JPEGs and videos are 1080x1920 MP4s with HTTP
 * Range support. A clip matches a manifest entry when any of its texts
 * (hook/title or caption) contains any of the entry's keys, case-insensitive;
 * the same creative carries the same text on TikTok, YouTube and Instagram,
 * so one entry serves every platform version of a clip. First entry wins.
 * Unmatched clips fall back to their stored thumbnail, then the YouTube
 * hqdefault thumb, then a branded placeholder image, so no card ever shows
 * a broken image.
 */

export const MEDIA_MANIFEST_URL = "https://stats.sneaky.cv/media.json";

/** Timeout for the manifest fetch in the browser, in milliseconds. */
export const MEDIA_FETCH_TIMEOUT_MS = 8_000;

export type MediaManifestEntry = {
  keys: string[];
  video: string;
  thumb: string;
};

export type MediaManifest = {
  base: string;
  entries: MediaManifestEntry[];
};

/** A manifest entry resolved to absolute URLs for one clip. */
export type ResolvedMedia = {
  entry: MediaManifestEntry;
  videoUrl: string;
  thumbUrl: string;
};

/** The texts a clip can be matched by: its hook/title and its caption. */
export type MediaMatchText = {
  hook?: string | null;
  caption?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** True for values that need no base join: absolute http(s) or data URLs. */
function isAbsoluteUrl(value: string): boolean {
  return /^(https?:\/\/|data:)/i.test(value);
}

/**
 * Joins a manifest `base` and a file name into one URL. A file that is
 * already an absolute URL is used as-is; a single slash separates base and
 * file regardless of trailing/leading slashes.
 */
export function buildMediaUrl(base: string, file: string): string {
  const cleanFile = file.trim();
  if (isAbsoluteUrl(cleanFile)) return cleanFile;
  const cleanBase = base.trim();
  if (!cleanBase) return cleanFile.replace(/^\/+/, "");
  return `${cleanBase.replace(/\/+$/, "")}/${cleanFile.replace(/^\/+/, "")}`;
}

/**
 * Parses the upstream manifest payload. Never throws: a non-object payload
 * or a missing/invalid `base` (with only relative files) becomes null, and
 * malformed entries are dropped instead of failing the whole manifest.
 * Entries keep their upstream order; the first matching entry wins a clip.
 */
export function parseMediaManifest(input: unknown): MediaManifest | null {
  if (!isRecord(input)) return null;
  const base = strOrNull(input.base) ?? "";
  const rawClips = Array.isArray(input.clips) ? input.clips : [];
  const entries: MediaManifestEntry[] = [];
  for (const raw of rawClips) {
    if (!isRecord(raw)) continue;
    const video = strOrNull(raw.video);
    const thumb = strOrNull(raw.thumb);
    if (!video || !thumb) continue;
    // Without a base only absolute file URLs can be resolved.
    if (!base && (!isAbsoluteUrl(video) || !isAbsoluteUrl(thumb))) continue;
    const keys = Array.isArray(raw.keys)
      ? raw.keys.map((key) => strOrNull(key)).filter((key): key is string => key !== null)
      : [];
    entries.push({ keys, video, thumb });
  }
  if (!base && entries.length === 0) return null;
  return { base, entries };
}

/**
 * Finds the manifest entry for a clip: the first entry (in manifest order)
 * where any of the clip's texts contains any of the entry's keys,
 * case-insensitive substring on both sides. Null when nothing matches.
 */
export function findMediaForClip(
  clip: MediaMatchText,
  manifest: MediaManifest | null,
): ResolvedMedia | null {
  if (!manifest) return null;
  const haystacks = [clip.hook, clip.caption]
    .filter((text): text is string => typeof text === "string" && text.trim().length > 0)
    .map((text) => text.toLowerCase());
  if (haystacks.length === 0) return null;
  for (const entry of manifest.entries) {
    for (const key of entry.keys) {
      const needle = key.trim().toLowerCase();
      if (!needle) continue;
      if (haystacks.some((haystack) => haystack.includes(needle))) {
        return {
          entry,
          videoUrl: buildMediaUrl(manifest.base, entry.video),
          thumbUrl: buildMediaUrl(manifest.base, entry.thumb),
        };
      }
    }
  }
  return null;
}

/**
 * A real YouTube video id is 11 characters of [A-Za-z0-9_-]. The strict
 * length matters: live-only synthetic clip ids like `live-yt-<8 hex hash>`
 * (for Shorts whose sentence arrived in the feed's id field) must not be
 * mistaken for video ids.
 */
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function isYouTubeId(value: string | null | undefined): boolean {
  return typeof value === "string" && YOUTUBE_ID_RE.test(value);
}

const YOUTUBE_URL_PATTERNS: RegExp[] = [
  /youtube(?:-nocookie)?\.com\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/,
  /youtube(?:-nocookie)?\.com\/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/,
  /youtu\.be\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/,
];

/**
 * Extracts a YouTube video id from a clip: its url / embed url (Shorts,
 * watch, embed or youtu.be shapes), a `live-yt-<id>` synthetic id, or a
 * bare 11-character clip id. Anything else (sentences, hashes) is no id.
 */
export function extractYouTubeId(
  clip: Pick<Clip, "id" | "url" | "video_embed_url">,
): string | null {
  for (const source of [clip.url, clip.video_embed_url]) {
    if (!source) continue;
    for (const pattern of YOUTUBE_URL_PATTERNS) {
      const match = source.match(pattern);
      if (match?.[1]) return match[1];
    }
  }
  if (clip.id.startsWith("live-yt-")) {
    const rest = clip.id.slice("live-yt-".length);
    if (isYouTubeId(rest)) return rest;
  }
  if (isYouTubeId(clip.id)) return clip.id;
  return null;
}

export function youtubeThumbUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube.com/embed/${id}`;
}

/**
 * Branded placeholder shown when a clip has no usable image at all: a 9:16
 * dark panel with the Pilaris wordmark, served as an inline SVG data URI.
 * As an <img> source it always loads (naturalWidth > 0), so a card never
 * renders a broken image or raw "no thumbnail" text.
 */
export const PLACEHOLDER_THUMB_URL: string = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960">` +
    `<rect width="540" height="960" fill="#121216"/>` +
    `<rect x="24" y="24" width="492" height="912" rx="24" fill="none" stroke="#22222a" stroke-width="2"/>` +
    `<circle cx="270" cy="430" r="52" fill="#d6ff4f"/>` +
    `<path d="M252 404l44 26-44 26z" fill="#0b0b0d"/>` +
    `<text x="270" y="556" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="bold" letter-spacing="8" fill="#f2f2f4">PILARIS</text>` +
    `<text x="270" y="596" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" letter-spacing="2" fill="#8b8b95">pilaris.pro</text>` +
    `</svg>`,
)}`;

/**
 * Ordered thumbnail sources for a clip, first usable wins in the <img>:
 * manifest thumb, then the clip's stored thumbnail_url, then the YouTube
 * hqdefault thumb, then the branded placeholder (always last, always loads).
 * Duplicates are removed.
 */
export function resolveThumbSources(clip: Clip, media: ResolvedMedia | null): string[] {
  const sources: string[] = [];
  const push = (value: string | null | undefined) => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed && !sources.includes(trimmed)) sources.push(trimmed);
  };
  push(media?.thumbUrl);
  push(clip.thumbnail_url);
  const ytId = extractYouTubeId(clip);
  if (ytId) push(youtubeThumbUrl(ytId));
  push(PLACEHOLDER_THUMB_URL);
  return sources;
}

/** Poster for the player: the same first-choice thumb as the card. */
export function resolvePosterUrl(clip: Clip, media: ResolvedMedia | null): string {
  return resolveThumbSources(clip, media)[0] ?? PLACEHOLDER_THUMB_URL;
}

export type ClipPreview =
  | { kind: "video"; url: string }
  | { kind: "youtube"; url: string; id: string };

/**
 * Playable preview for a clip, in order: the manifest MP4, then the clip's
 * stored video_url (native player), then a YouTube embed iframe for clips
 * carrying a video id. Null when nothing can play in-page.
 */
export function resolvePreview(clip: Clip, media: ResolvedMedia | null): ClipPreview | null {
  if (media?.videoUrl) return { kind: "video", url: media.videoUrl };
  const stored = typeof clip.video_url === "string" ? clip.video_url.trim() : "";
  if (stored) return { kind: "video", url: stored };
  const ytId = extractYouTubeId(clip);
  if (ytId) return { kind: "youtube", url: youtubeEmbedUrl(ytId), id: ytId };
  return null;
}

export function hasPlayablePreview(clip: Clip, media: ResolvedMedia | null): boolean {
  return resolvePreview(clip, media) !== null;
}

/**
 * Fetches and parses the media manifest. Never throws: any network,
 * timeout, non-200 or invalid-payload failure resolves to null, and the
 * caller falls back to stored/YouTube thumbnails only.
 */
export async function fetchMediaManifest(
  url: string = MEDIA_MANIFEST_URL,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = MEDIA_FETCH_TIMEOUT_MS,
): Promise<MediaManifest | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }
    return parseMediaManifest(payload);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
