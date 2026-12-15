import type { AccountStatsMap } from "./store";
import type {
  BrandStats,
  Clip,
  CronJob,
  Platform,
  PlatformMetric,
  Summary,
} from "./types";
import { PLATFORMS } from "./types";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Bucharest",
});

/** Bucharest calendar day for an ISO timestamp. */
export function bucharestDay(iso: string): string {
  return dayFmt.format(new Date(iso));
}

export type DaySeries = {
  date: string;
  tiktok: number | null;
  youtube: number | null;
  instagram: number | null;
  total: number;
};

export type EngagementDay = {
  date: string;
  likes: number | null;
  comments: number | null;
};

export type ChannelTotals = {
  platform: Platform;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  followers: number | null;
  account_views: number | null;
  account_likes: number | null;
  hasData: boolean;
};

export type Overview = {
  totalViews: number;
  hasViews: boolean;
  hasEngagement: boolean;
  channels: ChannelTotals[];
  days: DaySeries[];
  engagementDays: EngagementDay[];
  totals: {
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saves: number | null;
  };
  top: Clip[];
  bestHook: string | null;
  summaries: Summary[];
  jobs: { scheduled: number; running: number; failed: number; hasRunData: boolean };
  stats: { users: number; servers: number };
};

type Sums = Partial<Record<keyof PlatformMetric, number | null>>;

function addValue(current: number | null | undefined, value: number | null): number | null {
  if (value === null) return current ?? null;
  return (current ?? 0) + value;
}

function byDate(clips: Clip[]): string[] {
  return Array.from(new Set(clips.map((clip) => bucharestDay(clip.posted_at)))).sort();
}

export function buildOverview(
  clips: Clip[],
  crons: CronJob[],
  summaries: Summary[],
  brand: BrandStats,
  accounts: AccountStatsMap,
  hasRuns: boolean,
): Overview {
  /* Channel totals across all clips. A value stays null until some clip has it. */
  const channelSums: Record<Platform, Sums> = {
    tiktok: {},
    youtube: {},
    instagram: {},
  };
  for (const clip of clips) {
    for (const platform of PLATFORMS) {
      const metric = clip.stats[platform];
      for (const key of ["views", "likes", "comments", "shares", "saves"] as const) {
        if (metric[key] !== null) {
          channelSums[platform][key] = addValue(channelSums[platform][key], metric[key]);
        }
      }
    }
  }

  const channels: ChannelTotals[] = PLATFORMS.map((platform) => {
    const sums = channelSums[platform];
    const account = accounts[platform];
    return {
      platform,
      views: sums.views ?? null,
      likes: sums.likes ?? null,
      comments: sums.comments ?? null,
      shares: sums.shares ?? null,
      saves: sums.saves ?? null,
      followers: account?.followers ?? null,
      account_views: account?.total_views ?? null,
      account_likes: account?.total_likes ?? null,
      hasData: Object.values(sums).some((value) => value !== null && value !== undefined),
    };
  });

  const totalViews = channels.reduce((sum, channel) => sum + (channel.views ?? 0), 0);
  const hasViews = channels.some((channel) => channel.views !== null);

  const totalOf = (key: "likes" | "comments" | "shares" | "saves"): number | null => {
    let total: number | null = null;
    for (const channel of channels) {
      if (channel[key] !== null) total = (total ?? 0) + channel[key];
    }
    return total;
  };
  const totals = {
    likes: totalOf("likes"),
    comments: totalOf("comments"),
    shares: totalOf("shares"),
    saves: totalOf("saves"),
  };

  /* Daily points by post date (Bucharest day), last 7 days that have clips. */
  const dates = byDate(clips).slice(-7);
  const days: DaySeries[] = dates.map((date) => {
    const dayClips = clips.filter((clip) => bucharestDay(clip.posted_at) === date);
    const value = (platform: Platform): number | null => {
      let total: number | null = null;
      for (const clip of dayClips) {
        const views = clip.stats[platform].views;
        if (views !== null) total = (total ?? 0) + views;
      }
      return total;
    };
    const tiktok = value("tiktok");
    const youtube = value("youtube");
    const instagram = value("instagram");
    return {
      date,
      tiktok,
      youtube,
      instagram,
      total: (tiktok ?? 0) + (youtube ?? 0) + (instagram ?? 0),
    };
  });

  const engagementDays: EngagementDay[] = dates.map((date) => {
    let likes: number | null = null;
    let comments: number | null = null;
    for (const clip of clips) {
      if (bucharestDay(clip.posted_at) !== date) continue;
      for (const platform of PLATFORMS) {
        const metric = clip.stats[platform];
        if (metric.likes !== null) likes = (likes ?? 0) + metric.likes;
        if (metric.comments !== null) comments = (comments ?? 0) + metric.comments;
      }
    }
    return { date, likes, comments };
  });

  const hasEngagement = totals.likes !== null || totals.comments !== null;

  const top = [...clips]
    .filter((clip) => clip.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 3);
  const bestHook = top[0]?.hook ?? null;

  const hasRunData =
    hasRuns || crons.some((cron) => cron.status === "ok" || cron.status === "failed" || cron.status === "running");

  return {
    totalViews,
    hasViews,
    hasEngagement,
    channels,
    days,
    engagementDays,
    totals,
    top,
    bestHook,
    summaries,
    jobs: {
      scheduled: crons.length,
      running: crons.filter((cron) => cron.status === "running").length,
      failed: crons.filter((cron) => cron.status === "failed").length,
      hasRunData,
    },
    stats: { users: brand.users, servers: brand.servers },
  };
}

export function winRate(clip: Clip): number {
  const total = clip.wins + clip.losses;
  if (total === 0) return 0;
  return Math.round((clip.wins / total) * 100);
}
