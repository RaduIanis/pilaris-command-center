import { addDays, bucketLabel, bucketLabelLong, bucharestDay } from "./periods";
import { clipEngagement, clipSummary, type ClipPlatformRow } from "./stats";
import { PLATFORMS, type Clip, type Platform } from "./types";

/**
 * Data helpers behind the home charts. Everything is all-platform
 * (TikTok + YouTube Shorts + Instagram) and honest about gaps: a day with
 * no numbers on a platform is null for that platform ("no data"), never a
 * fake 0 — except cumulative sums, which carry the last known total
 * forward until the next known day.
 */

export type DailyPlatformPoint = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

function emptyDailyPlatform(): DailyPlatformPoint {
  return { views: null, likes: null, comments: null, shares: null, saves: null };
}

export type DailyPoint = {
  /** Bucharest day, YYYY-MM-DD. */
  key: string;
  label: string;
  labelLong: string;
  /** Total views across the platforms that reported that day. Null when none did. */
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Per-platform numbers for the day (TikTok, YouTube Shorts, Instagram). */
  byPlatform: Record<Platform, DailyPlatformPoint>;
  /** Convenience view of byPlatform[*].views. */
  viewsByPlatform: Record<Platform, number | null>;
  /** Clips posted that day, whether or not they carry numbers. */
  clipsPosted: number;
};

function addValue(current: number | null, value: number | null): number | null {
  if (value === null) return current;
  return (current ?? 0) + value;
}

function sumKnown(values: Array<number | null>): number | null {
  let total: number | null = null;
  for (const value of values) if (value !== null) total = (total ?? 0) + value;
  return total;
}

/**
 * Views/likes/comments (across all three platforms) per Bucharest day for
 * the last `days` days ending with the day containing `now`, oldest first.
 * Clips are bucketed by post date and summed per platform.
 */
export function dailyPlatformSeries(clips: Clip[], now: Date = new Date(), days = 14): DailyPoint[] {
  const count = Math.min(90, Math.max(1, Math.floor(days) || 1));
  const today = bucharestDay(now.toISOString());
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) keys.push(addDays(today, -i));

  const byKey = new Map<string, DailyPoint>();
  for (const key of keys) {
    byKey.set(key, {
      key,
      label: bucketLabel(key, "day"),
      labelLong: bucketLabelLong(key, "day"),
      views: null,
      likes: null,
      comments: null,
      byPlatform: { tiktok: emptyDailyPlatform(), youtube: emptyDailyPlatform(), instagram: emptyDailyPlatform() },
      viewsByPlatform: { tiktok: null, youtube: null, instagram: null },
      clipsPosted: 0,
    });
  }

  for (const clip of clips) {
    const postedMs = new Date(clip.posted_at).getTime();
    if (Number.isNaN(postedMs)) continue;
    const bucket = byKey.get(bucharestDay(clip.posted_at));
    if (!bucket) continue;
    bucket.clipsPosted += 1;
    for (const platform of PLATFORMS) {
      const metric = clip.stats[platform];
      const day = bucket.byPlatform[platform];
      day.views = addValue(day.views, metric.views);
      day.likes = addValue(day.likes, metric.likes);
      day.comments = addValue(day.comments, metric.comments);
      day.shares = addValue(day.shares, metric.shares);
      day.saves = addValue(day.saves, metric.saves);
      bucket.viewsByPlatform[platform] = day.views;
    }
  }

  const points = keys.map((key) => byKey.get(key) as DailyPoint);
  for (const point of points) {
    point.views = sumKnown(PLATFORMS.map((platform) => point.byPlatform[platform].views));
    point.likes = sumKnown(PLATFORMS.map((platform) => point.byPlatform[platform].likes));
    point.comments = sumKnown(PLATFORMS.map((platform) => point.byPlatform[platform].comments));
  }
  return points;
}

export type CumulativePoint = DailyPoint & {
  /** Running total across platforms; null until the first known day. */
  cumulative: number | null;
  /** Running total per platform; null until that platform's first known day. */
  cumulativeByPlatform: Record<Platform, number | null>;
};

/** Running per-platform (and total) view totals over the points, in order. Unknown days carry the last total. */
export function cumulativeSeries(points: DailyPoint[]): CumulativePoint[] {
  const running: Record<Platform, number | null> = { tiktok: null, youtube: null, instagram: null };
  return points.map((point) => {
    for (const platform of PLATFORMS) {
      const views = point.byPlatform?.[platform]?.views ?? null;
      if (views !== null) running[platform] = (running[platform] ?? 0) + views;
    }
    return {
      ...point,
      cumulativeByPlatform: { ...running },
      cumulative: sumKnown(PLATFORMS.map((platform) => running[platform])),
    };
  });
}

export type TopClipEntry = {
  clip: Clip;
  /** Total views across all platforms. Always a known positive number for ranked entries. */
  views: number;
  likes: number | null;
  comments: number | null;
  /** Cross-platform engagement (likes + comments) / views, or null when missing. */
  engagement: number | null;
  viewsByPlatform: Record<Platform, number | null>;
  rows: ClipPlatformRow[];
};

/**
 * Top clips by total views across TikTok + Shorts + Instagram (descending).
 * Clips without known positive total views never rank. Ties go to the newer
 * post, then the smaller id, so the order is stable between live polls.
 */
export function topClips(clips: Clip[], limit = 5): TopClipEntry[] {
  const entries: TopClipEntry[] = [];
  for (const clip of clips) {
    const summary = clipSummary(clip.stats);
    if (summary.totalViews === null || summary.totalViews <= 0) continue;
    entries.push({
      clip,
      views: summary.totalViews,
      likes: summary.likes,
      comments: summary.comments,
      engagement: clipEngagement(clip.stats),
      viewsByPlatform: {
        tiktok: clip.stats.tiktok.views,
        youtube: clip.stats.youtube.views,
        instagram: clip.stats.instagram.views,
      },
      rows: summary.rows,
    });
  }
  entries.sort((a, b) => {
    if (b.views !== a.views) return b.views - a.views;
    if (a.clip.posted_at !== b.clip.posted_at) return a.clip.posted_at < b.clip.posted_at ? 1 : -1;
    return a.clip.id.localeCompare(b.clip.id);
  });
  return entries.slice(0, Math.max(0, limit));
}

export type ChartPoint = { x: number; y: number; value: number; index: number };

/**
 * Scales values into chart coordinates: known values become points between
 * `padY` (max) and `height - padY` (zero), spread across `padX..width-padX`.
 * Null values keep their slot as null so gaps stay visible to the caller.
 * A single known value sits in the middle horizontally.
 */
export function linePoints(
  values: Array<number | null>,
  width: number,
  height: number,
  padX = 0,
  padY = 0,
): Array<ChartPoint | null> {
  const known = values.filter((value): value is number => value !== null);
  const max = known.length > 0 ? Math.max(...known, 0) : 0;
  const innerW = Math.max(0, width - padX * 2);
  const innerH = Math.max(0, height - padY * 2);
  return values.map((value, index) => {
    if (value === null) return null;
    const x = values.length <= 1 ? width / 2 : padX + (index / (values.length - 1)) * innerW;
    const y = max > 0 ? height - padY - (value / max) * innerH : height - padY;
    return { x, y, value, index };
  });
}

/**
 * Smooth SVG path through points (Catmull-Rom spline as cubic beziers).
 * One point draws just the move, two points a straight line.
 */
export function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  const first = points[0] as { x: number; y: number };
  if (points.length === 1) return `M${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  let path = `M${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)] as { x: number; y: number };
    const p1 = points[i] as { x: number; y: number };
    const p2 = points[i + 1] as { x: number; y: number };
    const p3 = points[Math.min(points.length - 1, i + 2)] as { x: number; y: number };
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return path;
}
