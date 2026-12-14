import type { Clip, CronJob, Metric, Platform, Summary } from "./types";
import { PLATFORMS } from "./types";

export type Series = {
  platform: Platform;
  values: number[];
  today: number;
  yesterday: number;
};

export type Overview = {
  totalToday: number;
  totalYesterday: number;
  series: Series[];
  days: string[];
  best: Clip | null;
  summaries: Summary[];
  jobs: { running: number; failed: number; waiting: number };
  stats: { users: number; servers: number };
};

export function buildOverview(
  clips: Clip[],
  metrics: Metric[],
  crons: CronJob[],
  summaries: Summary[],
  stats: { users: number; servers: number },
): Overview {
  const dates = Array.from(new Set(metrics.map((metric) => metric.date))).sort();
  const lastSeven = dates.slice(-7);

  const series: Series[] = PLATFORMS.map((platform) => {
    const values = lastSeven.map((date) => {
      const row = metrics.find((metric) => metric.date === date && metric.platform === platform);
      return row?.views ?? 0;
    });
    const today = values[values.length - 1] ?? 0;
    const yesterday = values[values.length - 2] ?? 0;
    return { platform, values, today, yesterday };
  });

  const totalToday = series.reduce((sum, entry) => sum + entry.today, 0);
  const totalYesterday = series.reduce((sum, entry) => sum + entry.yesterday, 0);

  const cutoff = Date.now() - 48 * 3600_000;
  const recent = clips.filter((clip) => new Date(clip.posted_at).getTime() >= cutoff);
  const pool = recent.length > 0 ? recent : clips;
  const best = pool.reduce<Clip | null>(
    (winner, clip) => (winner === null || clip.views > winner.views ? clip : winner),
    null,
  );

  return {
    totalToday,
    totalYesterday,
    series,
    days: lastSeven,
    best,
    summaries,
    jobs: {
      running: crons.filter((cron) => cron.status === "running").length,
      failed: crons.filter((cron) => cron.status === "failed").length,
      waiting: crons.filter((cron) => cron.status === "ok").length,
    },
    stats,
  };
}

export function winRate(clip: Clip): number {
  const total = clip.wins + clip.losses;
  if (total === 0) return 0;
  return Math.round((clip.wins / total) * 100);
}
