import { PLATFORMS, type PlatformMetric, type PlatformStats } from "./types";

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
