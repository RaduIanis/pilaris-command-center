import { PLATFORMS, type Clip, type Platform } from "./types";

/**
 * Period bucketing and aggregation. This is the single place that knows how a
 * clip's posted_at maps to a day / week (Monday start) / month bucket in
 * Europe/Bucharest time, and how clips are summed inside a bucket.
 * A null metric always means "no data yet", never zero.
 */

export type Period = "day" | "week" | "month";

export const PERIODS: readonly Period[] = ["day", "week", "month"];

/** How many buckets the overview shows per period, ending with the current one. */
export const PERIOD_WINDOW: Record<Period, number> = { day: 14, week: 8, month: 6 };

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Bucharest",
});

/** Bucharest calendar day (YYYY-MM-DD) for an ISO timestamp. Throws on an invalid date. */
export function bucharestDay(iso: string): string {
  return dayFmt.format(new Date(iso));
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

type DayParts = { y: number; m: number; d: number };

function parseDay(day: string): DayParts {
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  return { y, m, d };
}

function formatDay(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Adds n days to a YYYY-MM-DD day string (calendar arithmetic in UTC, no DST issues). */
export function addDays(day: string, n: number): string {
  const { y, m, d } = parseDay(day);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return formatDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Monday (YYYY-MM-DD) of the week containing the given day. Weeks start on Monday. */
export function mondayOf(day: string): string {
  const { y, m, d } = parseDay(day);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** Adds n months to a YYYY-MM month key. */
export function addMonths(monthKey: string, n: number): string {
  const [y = 1970, m = 1] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

/** Bucket key (YYYY-MM-DD, or YYYY-MM for months) for a Bucharest calendar day. */
export function bucketKeyForDay(day: string, period: Period): string {
  if (period === "day") return day;
  if (period === "week") return mondayOf(day);
  return day.slice(0, 7);
}

/** Bucket key for an ISO timestamp, in Europe/Bucharest time. */
export function bucketKey(iso: string, period: Period): string {
  return bucketKeyForDay(bucharestDay(iso), period);
}

/** Bucket keys for the window ending with the current bucket, oldest first. */
export function bucketKeys(period: Period, now = new Date()): string[] {
  const count = PERIOD_WINDOW[period];
  const today = bucharestDay(now.toISOString());
  const keys: string[] = [];
  if (period === "day") {
    for (let i = count - 1; i >= 0; i -= 1) keys.push(addDays(today, -i));
  } else if (period === "week") {
    const currentMonday = mondayOf(today);
    for (let i = count - 1; i >= 0; i -= 1) keys.push(addDays(currentMonday, -7 * i));
  } else {
    const currentMonth = today.slice(0, 7);
    for (let i = count - 1; i >= 0; i -= 1) keys.push(addMonths(currentMonth, -i));
  }
  return keys;
}

const dayShortFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayLongFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthFmt = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function noonUtc(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00Z`);
}

/** Short bucket label for charts: "15 Dec", "14 Dec" (week), "Dec 2026" (month). */
export function bucketLabel(key: string, period: Period): string {
  if (period === "month") return monthFmt.format(noonUtc(`${key}-01`));
  return dayShortFmt.format(noonUtc(key));
}

/** Long bucket label for tables: "15 December 2026", "Week of 14 December 2026". */
export function bucketLabelLong(key: string, period: Period): string {
  if (period === "month") return monthFmt.format(noonUtc(`${key}-01`));
  const text = dayLongFmt.format(noonUtc(key));
  return period === "week" ? `Week of ${text}` : text;
}

export type BestClipRef = {
  id: string;
  hook: string;
  views: number;
  posted_at: string;
};

export type PeriodBucket = {
  key: string;
  label: string;
  labelLong: string;
  viewsByPlatform: Record<Platform, number | null>;
  /** Sum of the known per-platform totals. Null when no clip in the bucket has views. */
  totalViews: number | null;
  likes: number | null;
  comments: number | null;
  /** Clips whose posted_at falls in the bucket, whether or not they have numbers. */
  clipsPosted: number;
  /** Clips in the bucket with at least one known channel view count. */
  clipsWithViews: number;
  /** totalViews / clipsWithViews. Null when there is nothing to average. */
  avgViewsPerClip: number | null;
  bestClip: BestClipRef | null;
};

export type PeriodSummary = {
  viewsByPlatform: Record<Platform, number | null>;
  totalViews: number | null;
  likes: number | null;
  comments: number | null;
  clipsPosted: number;
  clipsWithViews: number;
  avgViewsPerClip: number | null;
  bestClip: BestClipRef | null;
};

function addValue(current: number | null, value: number | null): number | null {
  if (value === null) return current;
  return (current ?? 0) + value;
}

/** Views of one clip summed over the channels that report them; null when none do. */
function clipKnownViews(clip: Clip): number | null {
  let total: number | null = null;
  for (const platform of PLATFORMS) {
    const views = clip.stats[platform].views;
    if (views !== null) total = (total ?? 0) + views;
  }
  return total;
}

/** Best clip wins on views; ties go to the earliest post, then the smallest id. */
function isBetterClip(candidate: BestClipRef, current: BestClipRef | null): boolean {
  if (!current) return true;
  if (candidate.views !== current.views) return candidate.views > current.views;
  if (candidate.posted_at !== current.posted_at) return candidate.posted_at < current.posted_at;
  return candidate.id < current.id;
}

/**
 * Aggregates clips into the last PERIOD_WINDOW[period] buckets ending with the
 * current one (Europe/Bucharest). Buckets with no clips are still returned,
 * with null metrics, so charts and tables show honest gaps.
 */
export function aggregatePeriod(clips: Clip[], period: Period, now = new Date()): PeriodBucket[] {
  const keys = bucketKeys(period, now);
  const byKey = new Map<string, PeriodBucket>();
  for (const key of keys) {
    byKey.set(key, {
      key,
      label: bucketLabel(key, period),
      labelLong: bucketLabelLong(key, period),
      viewsByPlatform: { tiktok: null, youtube: null, instagram: null },
      totalViews: null,
      likes: null,
      comments: null,
      clipsPosted: 0,
      clipsWithViews: 0,
      avgViewsPerClip: null,
      bestClip: null,
    });
  }

  for (const clip of clips) {
    const posted = new Date(clip.posted_at).getTime();
    if (Number.isNaN(posted)) continue;
    const bucket = byKey.get(bucketKey(clip.posted_at, period));
    if (!bucket) continue; // outside the window
    bucket.clipsPosted += 1;

    for (const platform of PLATFORMS) {
      const metric = clip.stats[platform];
      bucket.viewsByPlatform[platform] = addValue(bucket.viewsByPlatform[platform], metric.views);
      bucket.likes = addValue(bucket.likes, metric.likes);
      bucket.comments = addValue(bucket.comments, metric.comments);
    }

    const knownViews = clipKnownViews(clip);
    if (knownViews !== null) {
      bucket.clipsWithViews += 1;
      bucket.totalViews = addValue(bucket.totalViews, knownViews);
      const candidate: BestClipRef = {
        id: clip.id,
        hook: clip.hook,
        views: knownViews,
        posted_at: clip.posted_at,
      };
      if (isBetterClip(candidate, bucket.bestClip)) bucket.bestClip = candidate;
    }
  }

  for (const bucket of byKey.values()) {
    bucket.avgViewsPerClip =
      bucket.totalViews !== null && bucket.clipsWithViews > 0
        ? Math.round((bucket.totalViews / bucket.clipsWithViews) * 10) / 10
        : null;
  }

  return keys.map((key) => byKey.get(key) as PeriodBucket);
}

/** Aggregates clips for every period at once (day, week, month). */
export function aggregateAllPeriods(
  clips: Clip[],
  now = new Date(),
): Record<Period, PeriodBucket[]> {
  return {
    day: aggregatePeriod(clips, "day", now),
    week: aggregatePeriod(clips, "week", now),
    month: aggregatePeriod(clips, "month", now),
  };
}

/** Totals over a window of buckets (the numbers behind the period selector). */
export function summarizeBuckets(buckets: PeriodBucket[]): PeriodSummary {
  const summary: PeriodSummary = {
    viewsByPlatform: { tiktok: null, youtube: null, instagram: null },
    totalViews: null,
    likes: null,
    comments: null,
    clipsPosted: 0,
    clipsWithViews: 0,
    avgViewsPerClip: null,
    bestClip: null,
  };
  for (const bucket of buckets) {
    for (const platform of PLATFORMS) {
      summary.viewsByPlatform[platform] = addValue(
        summary.viewsByPlatform[platform],
        bucket.viewsByPlatform[platform],
      );
    }
    summary.totalViews = addValue(summary.totalViews, bucket.totalViews);
    summary.likes = addValue(summary.likes, bucket.likes);
    summary.comments = addValue(summary.comments, bucket.comments);
    summary.clipsPosted += bucket.clipsPosted;
    summary.clipsWithViews += bucket.clipsWithViews;
    if (bucket.bestClip && isBetterClip(bucket.bestClip, summary.bestClip)) {
      summary.bestClip = bucket.bestClip;
    }
  }
  summary.avgViewsPerClip =
    summary.totalViews !== null && summary.clipsWithViews > 0
      ? Math.round((summary.totalViews / summary.clipsWithViews) * 10) / 10
      : null;
  return summary;
}
