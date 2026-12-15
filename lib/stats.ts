import {
  PLATFORM_LABEL,
  PLATFORMS,
  type Clip,
  type Platform,
  type PlatformMetric,
  type PlatformStats,
} from "./types";

/** True when this channel has at least one real number for the clip. */
export function hasChannelData(metric: PlatformMetric): boolean {
  return (
    metric.views !== null ||
    metric.likes !== null ||
    metric.comments !== null ||
    metric.shares !== null ||
    metric.saves !== null ||
    metric.reach !== null ||
    metric.impressions !== null
  );
}

/** Engagement for one channel: (likes + comments) / views. Null when the inputs are missing. */
export function channelRate(metric: PlatformMetric): number | null {
  if (metric.views === null || metric.views <= 0) return null;
  if (metric.likes === null && metric.comments === null) return null;
  return ((metric.likes ?? 0) + (metric.comments ?? 0)) / metric.views;
}

/** Engagement across the channels that have both views and likes/comments. */
export function clipEngagement(stats: PlatformStats): number | null {
  let views = 0;
  let interactions = 0;
  let known = false;
  for (const platform of PLATFORMS) {
    const metric = stats[platform];
    const rate = channelRate(metric);
    if (rate === null || metric.views === null) continue;
    views += metric.views;
    interactions += (metric.likes ?? 0) + (metric.comments ?? 0);
    known = true;
  }
  if (!known || views <= 0) return null;
  return interactions / views;
}

export function formatRate(rate: number | null): string {
  if (rate === null) return "—";
  return `${(rate * 100).toFixed(1)}%`;
}

/** Sum of the 3 channels for one metric. Null when no channel has it. */
export function sumChannel(
  stats: PlatformStats,
  key: keyof PlatformMetric,
): number | null {
  let total: number | null = null;
  for (const platform of PLATFORMS) {
    const value = stats[platform][key];
    if (value !== null) total = (total ?? 0) + value;
  }
  return total;
}

/** Short badge shown on a clip card / chart legend for each platform. */
export const PLATFORM_BADGE: Record<Platform, string> = {
  tiktok: "TT",
  youtube: "YT Shorts",
  instagram: "IG",
};

/** Exact display string for one metric: grouped integer, or "—" for no data. */
export function formatMetricValue(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("en").format(value);
}

/** One platform row of a clip card: every metric of that platform, null = dash. */
export type ClipPlatformRow = {
  platform: Platform;
  /** Full name, e.g. "YouTube Shorts". */
  label: string;
  /** Badge, e.g. "TT" / "YT Shorts" / "IG". */
  badge: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  /** (likes + comments) / views on this platform, or null when missing. */
  engagement: number | null;
  hasData: boolean;
};

/** Per-platform rows for one clip, in PLATFORMS order (TikTok, Shorts, Instagram). */
export function clipPlatformRows(stats: PlatformStats): ClipPlatformRow[] {
  return PLATFORMS.map((platform) => {
    const metric = stats[platform];
    return {
      platform,
      label: PLATFORM_LABEL[platform],
      badge: PLATFORM_BADGE[platform],
      views: metric.views,
      likes: metric.likes,
      comments: metric.comments,
      shares: metric.shares,
      saves: metric.saves,
      engagement: channelRate(metric),
      hasData: hasChannelData(metric),
    };
  });
}

/**
 * Everything a clip card header needs: the cross-platform totals (sum of the
 * known per-platform values, null when no platform reports that metric) and
 * the per-platform rows. A missing platform keeps its row with null metrics,
 * which the card renders as "—".
 */
export type ClipSummary = {
  totalViews: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  engagement: number | null;
  rows: ClipPlatformRow[];
};

export function clipSummary(stats: PlatformStats): ClipSummary {
  return {
    totalViews: sumChannel(stats, "views"),
    likes: sumChannel(stats, "likes"),
    comments: sumChannel(stats, "comments"),
    shares: sumChannel(stats, "shares"),
    saves: sumChannel(stats, "saves"),
    engagement: clipEngagement(stats),
    rows: clipPlatformRows(stats),
  };
}

export type PlatformMetricTotals = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

export type PlatformTotals = {
  byPlatform: Record<Platform, PlatformMetricTotals>;
  totalViews: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

/**
 * Per-platform totals summed over a set of clips (e.g. the clips a chart
 * window covers). A metric stays null until some clip on that platform
 * reports it; the headline totals sum the platforms that report it.
 */
export function platformTotals(clips: Clip[]): PlatformTotals {
  const byPlatform: Record<Platform, PlatformMetricTotals> = {
    tiktok: { views: null, likes: null, comments: null, shares: null, saves: null },
    youtube: { views: null, likes: null, comments: null, shares: null, saves: null },
    instagram: { views: null, likes: null, comments: null, shares: null, saves: null },
  };
  const keys = ["views", "likes", "comments", "shares", "saves"] as const;
  for (const clip of clips) {
    for (const platform of PLATFORMS) {
      const metric = clip.stats[platform];
      for (const key of keys) {
        const value = metric[key];
        if (value !== null) byPlatform[platform][key] = (byPlatform[platform][key] ?? 0) + value;
      }
    }
  }
  const sumOf = (key: keyof PlatformMetricTotals): number | null => {
    let total: number | null = null;
    for (const platform of PLATFORMS) {
      const value = byPlatform[platform][key];
      if (value !== null) total = (total ?? 0) + value;
    }
    return total;
  };
  return {
    byPlatform,
    totalViews: sumOf("views"),
    likes: sumOf("likes"),
    comments: sumOf("comments"),
    shares: sumOf("shares"),
    saves: sumOf("saves"),
  };
}
