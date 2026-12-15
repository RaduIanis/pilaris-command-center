import type { Clip, CronJob, Metric, Platform, Summary } from "./types";
import { PLATFORMS } from "./types";

export type Series = {
  platform: Platform;
  values: number[];
  /** Views on the latest day with data. */
  latest: number;
  /** Views on the day before the latest one with data. */
  previous: number;
  /** False when this channel has no metric rows at all. */
  hasData: boolean;
};

export type Overview = {
  totalLatest: number;
  totalPrevious: number;
  series: Series[];
  days: string[];
  /** Latest date that has metrics, YYYY-MM-DD. */
  asOf: string | null;
  prevDate: string | null;
  best: Clip | null;
  summaries: Summary[];
  jobs: { scheduled: number; running: number; failed: number; hasRunData: boolean };
  stats: { users: number; servers: number };
};

export function buildOverview(
  clips: Clip[],
  metrics: Metric[],
  crons: CronJob[],
  summaries: Summary[],
  stats: { users: number; servers: number },
  hasRuns: boolean,
): Overview {
  const dates = Array.from(new Set(metrics.map((metric) => metric.date))).sort();
  const lastSeven = dates.slice(-7);
  const asOf = dates[dates.length - 1] ?? null;
  const prevDate = dates[dates.length - 2] ?? null;

  const series: Series[] = PLATFORMS.map((platform) => {
    const hasData = metrics.some((metric) => metric.platform === platform);
    const values = lastSeven.map((date) => {
      const row = metrics.find((metric) => metric.date === date && metric.platform === platform);
      return row?.views ?? 0;
    });
    return {
      platform,
      values,
      latest: values[values.length - 1] ?? 0,
      previous: values[values.length - 2] ?? 0,
      hasData,
    };
  });

  const withData = series.filter((entry) => entry.hasData);
  const totalLatest = withData.reduce((sum, entry) => sum + entry.latest, 0);
  const totalPrevious = withData.reduce((sum, entry) => sum + entry.previous, 0);

  const cutoff = Date.now() - 48 * 3600_000;
  const recent = clips.filter((clip) => new Date(clip.posted_at).getTime() >= cutoff);
  const pool = recent.length > 0 ? recent : clips;
  const best = pool.reduce<Clip | null>(
    (winner, clip) => (winner === null || clip.views > winner.views ? clip : winner),
    null,
  );

  const hasRunData =
    hasRuns || crons.some((cron) => cron.status === "ok" || cron.status === "failed" || cron.status === "running");

  return {
    totalLatest,
    totalPrevious,
    series,
    days: lastSeven,
    asOf,
    prevDate,
    best,
    summaries,
    jobs: {
      scheduled: crons.length,
      running: crons.filter((cron) => cron.status === "running").length,
      failed: crons.filter((cron) => cron.status === "failed").length,
      hasRunData,
    },
    stats,
  };
}

export function winRate(clip: Clip): number {
  const total = clip.wins + clip.losses;
  if (total === 0) return 0;
  return Math.round((clip.wins / total) * 100);
}
