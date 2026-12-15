import { addDays, bucketLabel, bucketLabelLong, bucharestDay } from "./periods";
import { channelRate } from "./stats";
import type { Clip } from "./types";

/**
 * Data helpers behind the home charts. Everything is Instagram-only (the
 * numbers the owner reads) and honest about gaps: a day with no Instagram
 * numbers is null ("no data"), never a fake 0 — except cumulative sums,
 * which carry the last known total forward until the next known day.
 */

export type DailyPoint = {
  /** Bucharest day, YYYY-MM-DD. */
  key: string;
  label: string;
  labelLong: string;
  /** Instagram views of clips posted that day. Null when no clip reported any. */
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Clips posted that day, whether or not they carry Instagram numbers. */
  clipsPosted: number;
};

function addValue(current: number | null, value: number | null): number | null {
  if (value === null) return current;
  return (current ?? 0) + value;
}

/**
 * Instagram views per Bucharest day for the last `days` days ending with the
 * day containing `now`, oldest first. Clips are bucketed by post date.
 */
export function dailyInstagramSeries(clips: Clip[], now: Date = new Date(), days = 14): DailyPoint[] {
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
      clipsPosted: 0,
    });
  }

  for (const clip of clips) {
    const postedMs = new Date(clip.posted_at).getTime();
    if (Number.isNaN(postedMs)) continue;
    const bucket = byKey.get(bucharestDay(clip.posted_at));
    if (!bucket) continue;
    bucket.clipsPosted += 1;
    const ig = clip.stats.instagram;
    bucket.views = addValue(bucket.views, ig.views);
    bucket.likes = addValue(bucket.likes, ig.likes);
    bucket.comments = addValue(bucket.comments, ig.comments);
  }

  return keys.map((key) => byKey.get(key) as DailyPoint);
}

export type CumulativePoint = DailyPoint & {
  /** Running sum of known daily views; null until the first known day. */
  cumulative: number | null;
};

/** Running Instagram-view total over the points, in order. Unknown days carry the last total. */
export function cumulativeSeries(points: DailyPoint[]): CumulativePoint[] {
  let total: number | null = null;
  return points.map((point) => {
    if (point.views !== null) total = (total ?? 0) + point.views;
    return { ...point, cumulative: total };
  });
}

export type InstagramClipEntry = {
  clip: Clip;
  /** Instagram views. Always a known positive number for ranked entries. */
  views: number;
  likes: number | null;
  comments: number | null;
  /** (likes + comments) / views on Instagram, or null when inputs are missing. */
  engagement: number | null;
};

/**
 * Top clips by Instagram views (descending). Clips without known positive
 * Instagram views never rank. Ties go to the newer post, then the smaller id,
 * so the order is stable between live polls.
 */
export function topInstagramClips(clips: Clip[], limit = 5): InstagramClipEntry[] {
  const entries: InstagramClipEntry[] = [];
  for (const clip of clips) {
    const ig = clip.stats.instagram;
    if (ig.views === null || ig.views <= 0) continue;
    entries.push({
      clip,
      views: ig.views,
      likes: ig.likes,
      comments: ig.comments,
      engagement: channelRate(ig),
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
