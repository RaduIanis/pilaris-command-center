import { secondsAgo } from "./format";
import { type Platform } from "./types";

/**
 * The live stats feed (https://stats.sneaky.cv/live.json) as the dashboard
 * consumes it. Shape verified against the real payload on 2026-12-15:
 *
 *   { updated_at,
 *     instagram: { updated_at, followers, media_count, total_views, total_likes,
 *                  items: [{ code, taken_at, local, views, likes, comments, caption }] },
 *     youtube:   { updated_at, items: [{ id, views, title, likes }] },
 *     tiktok:    { updated_at, items: [{ dur, title, date, views, likes, comments }] } }
 *
 * TikTok items carry only a display date ("Dec 15, 1:11 PM", Bucharest wall
 * time, no year) and YouTube items no date at all. Instagram and TikTok items
 * are bucketed by their parsed post day; YouTube items are dated only by
 * matching them to a saved clip or a dated item of the same creative (see
 * lib/liveDates.ts and mergeLiveIntoClips in lib/liveMerge.ts). Every field
 * is optional and tolerated as missing.
 */

export const LIVE_FEED_URL = "https://stats.sneaky.cv/live.json";

/** How often the client polls /api/live while the tab is visible. */
export const POLL_INTERVAL_MS = 15_000;

/** Live fetch timeout on the server, in milliseconds, per attempt. */
export const LIVE_FETCH_TIMEOUT_MS = 10_000;

/** Upstream attempts per /api/live request: the first try plus one retry. */
export const LIVE_FETCH_MAX_ATTEMPTS = 2;

/** Consecutive failed polls before the badge may say "reconnecting". */
export const LIVE_RECONNECT_THRESHOLD = 3;

/** Quick retry after the first failed poll, in milliseconds. */
export const LIVE_FIRST_FAILURE_RETRY_MS = 1_500;

export type LiveIgItem = {
  code: string | null;
  taken_at: string | null;
  /** Bucharest wall-clock post time from the feed ("2026-12-15 16:51"), when present. */
  local: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  caption: string | null;
};

export type LiveYtItem = {
  id: string | null;
  title: string | null;
  views: number | null;
  likes: number | null;
};

export type LiveTtItem = {
  title: string | null;
  /** Display date from the feed ("Dec 15, 1:11 PM"), Bucharest wall time. Parsed for bucketing in lib/liveDates.ts. */
  date: string | null;
  dur: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
};

export type LiveInstagram = {
  updated_at: string | null;
  followers: number | null;
  media_count: number | null;
  total_views: number | null;
  total_likes: number | null;
  items: LiveIgItem[];
};

export type LivePlatformSection<Item> = {
  updated_at: string | null;
  items: Item[];
};

export type LiveFeed = {
  updated_at: string | null;
  instagram: LiveInstagram | null;
  youtube: LivePlatformSection<LiveYtItem> | null;
  tiktok: LivePlatformSection<LiveTtItem> | null;
};

export function emptyLiveFeed(): LiveFeed {
  return { updated_at: null, instagram: null, youtube: null, tiktok: null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A finite, non-negative number (number or numeric string), rounded. Anything else is no data. */
function numOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return Math.round(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.round(parsed);
  }
  return null;
}

function strOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function itemsOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseInstagram(value: unknown): LiveInstagram | null {
  if (!isRecord(value)) return null;
  const items: LiveIgItem[] = [];
  for (const entry of itemsOf(value.items)) {
    if (!isRecord(entry)) continue;
    items.push({
      code: isPlausibleInstagramCode(strOrNull(entry.code)) ? strOrNull(entry.code) : null,
      taken_at: strOrNull(entry.taken_at),
      local: strOrNull(entry.local),
      views: numOrNull(entry.views),
      likes: numOrNull(entry.likes),
      comments: numOrNull(entry.comments),
      caption: strOrNull(entry.caption),
    });
  }
  return {
    updated_at: strOrNull(value.updated_at),
    followers: numOrNull(value.followers),
    media_count: numOrNull(value.media_count),
    total_views: numOrNull(value.total_views),
    total_likes: numOrNull(value.total_likes),
    items,
  };
}

/**
 * A plausible YouTube video id is a short token with no spaces
 * ("F7JQUyAXVxQ"). The feed sometimes puts the Short's title text in the
 * `id` field instead (e.g. "aternos slept at midnight. pilaris does not.");
 * such a value can never build a watch URL, so it is treated as the title.
 */
export function isPlausibleYoutubeId(value: string | null | undefined): boolean {
  return typeof value === "string" && /^[A-Za-z0-9_-]{5,30}$/.test(value);
}

/** A plausible Instagram shortcode is likewise a bare token with no spaces. */
export function isPlausibleInstagramCode(value: string | null | undefined): boolean {
  return typeof value === "string" && /^[A-Za-z0-9_-]{3,40}$/.test(value);
}

function parseYoutube(value: unknown): LivePlatformSection<LiveYtItem> | null {
  if (!isRecord(value)) return null;
  const items: LiveYtItem[] = [];
  for (const entry of itemsOf(value.items)) {
    if (!isRecord(entry)) continue;
    const rawId = strOrNull(entry.id);
    const rawTitle = strOrNull(entry.title);
    const hasUsableId = isPlausibleYoutubeId(rawId);
    items.push({
      // Title-in-id shape: no usable id, so the sentence in `id` is the title.
      id: hasUsableId ? rawId : null,
      title: rawTitle ?? (hasUsableId ? null : rawId),
      views: numOrNull(entry.views),
      likes: numOrNull(entry.likes),
    });
  }
  return { updated_at: strOrNull(value.updated_at), items };
}

function parseTiktok(value: unknown): LivePlatformSection<LiveTtItem> | null {
  if (!isRecord(value)) return null;
  const items: LiveTtItem[] = [];
  for (const entry of itemsOf(value.items)) {
    if (!isRecord(entry)) continue;
    items.push({
      title: strOrNull(entry.title),
      date: strOrNull(entry.date),
      dur: strOrNull(entry.dur),
      views: numOrNull(entry.views),
      likes: numOrNull(entry.likes),
      comments: numOrNull(entry.comments),
    });
  }
  return { updated_at: strOrNull(value.updated_at), items };
}

/**
 * Parses the upstream payload into a LiveFeed. Never throws: a non-object
 * payload becomes an all-null feed, and missing or mistyped fields become
 * null ("no data"), never invented numbers.
 */
export function parseLiveFeed(input: unknown): LiveFeed {
  if (!isRecord(input)) return emptyLiveFeed();
  return {
    updated_at: strOrNull(input.updated_at),
    instagram: parseInstagram(input.instagram),
    youtube: parseYoutube(input.youtube),
    tiktok: parseTiktok(input.tiktok),
  };
}

export type LivePlatformSums = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Number of live items that carried at least one numeric metric. */
  items: number;
};

function sumField<T>(items: T[], pick: (item: T) => number | null): number | null {
  let total: number | null = null;
  for (const item of items) {
    const value = pick(item);
    if (value !== null) total = (total ?? 0) + value;
  }
  return total;
}

/** Sums of the live items per platform. A metric stays null until an item reports it. */
export function livePlatformSums(feed: LiveFeed | null, platform: Platform): LivePlatformSums {
  if (!feed) return { views: null, likes: null, comments: null, items: 0 };
  if (platform === "instagram") {
    const items = feed.instagram?.items ?? [];
    return {
      views: sumField(items, (item) => item.views),
      likes: sumField(items, (item) => item.likes),
      comments: sumField(items, (item) => item.comments),
      items: items.filter((item) => item.views !== null || item.likes !== null || item.comments !== null).length,
    };
  }
  if (platform === "youtube") {
    const items = feed.youtube?.items ?? [];
    return {
      views: sumField(items, (item) => item.views),
      likes: sumField(items, (item) => item.likes),
      comments: null, // the feed reports no YouTube comments
      items: items.filter((item) => item.views !== null || item.likes !== null).length,
    };
  }
  const items = feed.tiktok?.items ?? [];
  return {
    views: sumField(items, (item) => item.views),
    likes: sumField(items, (item) => item.likes),
    comments: sumField(items, (item) => item.comments),
    items: items.filter((item) => item.views !== null || item.likes !== null || item.comments !== null).length,
  };
}

/** Account-level Instagram numbers from the feed, when present. */
export function liveInstagramAccount(
  feed: LiveFeed | null,
): { followers: number | null; total_views: number | null; total_likes: number | null } {
  const ig = feed?.instagram ?? null;
  return {
    followers: ig?.followers ?? null,
    total_views: ig?.total_views ?? null,
    total_likes: ig?.total_likes ?? null,
  };
}

/** Freshness timestamp for one platform, falling back to the feed-level updated_at. */
export function liveUpdatedAt(feed: LiveFeed | null, platform?: Platform): string | null {
  if (!feed) return null;
  if (platform === "instagram") return feed.instagram?.updated_at ?? feed.updated_at;
  if (platform === "youtube") return feed.youtube?.updated_at ?? feed.updated_at;
  if (platform === "tiktok") return feed.tiktok?.updated_at ?? feed.updated_at;
  return feed.updated_at;
}

/**
 * Delay before retrying after `failures` consecutive failed polls:
 * 5s, 10s, 20s, 40s, then capped at 60s. Zero failures means the normal cadence.
 */
export function backoffDelayMs(failures: number): number {
  if (!Number.isFinite(failures) || failures <= 0) return POLL_INTERVAL_MS;
  return Math.min(5_000 * 2 ** (Math.floor(failures) - 1), 60_000);
}

/**
 * Delay before the next poll after `failures` consecutive failed polls.
 * The first failure retries once quickly (1.5s) so a single cold-serverless
 * hiccup never reaches the badge; from the second failure on, the normal
 * exponential backoff applies (10s, 20s, 40s, capped at 60s).
 */
export function nextPollDelayMs(failures: number): number {
  if (!Number.isFinite(failures) || failures <= 0) return POLL_INTERVAL_MS;
  if (Math.floor(failures) === 1) return LIVE_FIRST_FAILURE_RETRY_MS;
  return backoffDelayMs(failures);
}

export type LivePollStatus = "loading" | "live" | "paused" | "reconnecting";

/**
 * Poll bookkeeping shared by the client hook. `lastFetchedAt` is set only by
 * a successful poll and is never moved by a failure, so the "updated Ns ago"
 * age always counts from the last success and keeps growing through outages.
 */
export type LivePollState = {
  failures: number;
  lastFetchedAt: number | null;
  hasFeed: boolean;
};

export function livePollStateAfterSuccess(nowMs: number): LivePollState {
  return { failures: 0, lastFetchedAt: nowMs, hasFeed: true };
}

export function livePollStateAfterFailure(state: LivePollState): LivePollState {
  return { failures: state.failures + 1, lastFetchedAt: state.lastFetchedAt, hasFeed: state.hasFeed };
}

/**
 * Badge status from the poll state. One or two consecutive failures keep the
 * previous "live" (or still-"loading") state; only
 * LIVE_RECONNECT_THRESHOLD failures in a row show "reconnecting".
 */
export function liveStatusFor(state: {
  failures: number;
  hasFeed: boolean;
  hidden?: boolean;
}): LivePollStatus {
  if (state.hidden) return "paused";
  if (state.failures >= LIVE_RECONNECT_THRESHOLD) return "reconnecting";
  if (state.hasFeed) return "live";
  return "loading";
}

/**
 * Header badge text. The age always comes from `lastFetchedAt` (the last
 * successful fetch), never from the feed payload and never reset by a
 * failed poll, so "reconnecting" keeps showing how stale the numbers are.
 */
export function liveBadgeLabel(status: LivePollStatus, lastFetchedAt: number | null, nowMs: number): string {
  const age =
    lastFetchedAt !== null && Number.isFinite(lastFetchedAt) ? secondsAgo(lastFetchedAt, nowMs) : null;
  if (status === "live") return age ? `live · updated ${age}` : "live";
  if (status === "reconnecting") return age ? `reconnecting · updated ${age}` : "reconnecting";
  if (status === "paused") return "live paused";
  return "live · connecting";
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

export type LiveFetchResult =
  | { ok: true; payload: unknown }
  | { ok: false; error: string; timedOut: boolean };

/**
 * Fetches the upstream live payload with a per-attempt timeout. A timeout or
 * network error is retried once (LIVE_FETCH_MAX_ATTEMPTS total tries, each
 * with a fresh controller) before failing; a non-200 or invalid JSON answer
 * fails at once without a retry. Never throws.
 */
export async function fetchLiveFeedPayload(
  url: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = LIVE_FETCH_TIMEOUT_MS,
): Promise<LiveFetchResult> {
  for (let attempt = 1; attempt <= LIVE_FETCH_MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const upstream = await fetchFn(url, {
        cache: "no-store",
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      if (!upstream.ok) {
        return { ok: false, error: `live source returned ${upstream.status}`, timedOut: false };
      }
      try {
        const payload: unknown = await upstream.json();
        return { ok: true, payload };
      } catch {
        return { ok: false, error: "live source returned invalid JSON", timedOut: false };
      }
    } catch (error) {
      const timedOut = isAbortError(error);
      if (attempt >= LIVE_FETCH_MAX_ATTEMPTS) {
        return {
          ok: false,
          error: timedOut ? "live source timed out" : "live source unavailable",
          timedOut,
        };
      }
      // Timeout or network error on the first attempt: retry once.
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: "live source unavailable", timedOut: false };
}
