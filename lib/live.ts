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
 * TikTok items carry only a display date ("Dec 15, 1:11 PM") and YouTube items
 * no date at all, so live items are only summed into current totals — they are
 * never bucketed by day. Every field is optional and tolerated as missing.
 */

export const LIVE_FEED_URL = "https://stats.sneaky.cv/live.json";

/** How often the client polls /api/live while the tab is visible. */
export const POLL_INTERVAL_MS = 15_000;

/** Live fetch timeout on the server, in milliseconds. */
export const LIVE_FETCH_TIMEOUT_MS = 5_000;

export type LiveIgItem = {
  code: string | null;
  taken_at: string | null;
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
  /** Display date from the feed ("Dec 15, 1:11 PM"). Kept verbatim, never parsed for bucketing. */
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
      code: strOrNull(entry.code),
      taken_at: strOrNull(entry.taken_at),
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

function parseYoutube(value: unknown): LivePlatformSection<LiveYtItem> | null {
  if (!isRecord(value)) return null;
  const items: LiveYtItem[] = [];
  for (const entry of itemsOf(value.items)) {
    if (!isRecord(entry)) continue;
    items.push({
      id: strOrNull(entry.id),
      title: strOrNull(entry.title),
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
