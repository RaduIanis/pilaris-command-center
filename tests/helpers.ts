import { emptyStats, type Clip, type PlatformMetric } from "../lib/types";

function withMetric(base: PlatformMetric, partial?: Partial<PlatformMetric>): PlatformMetric {
  return partial ? { ...base, ...partial } : base;
}

/** Builds a Clip with per-channel metrics; every metric not given stays null ("no data"). */
export function makeClip(args: {
  id: string;
  posted_at: string;
  hook?: string;
  tiktok?: Partial<PlatformMetric>;
  youtube?: Partial<PlatformMetric>;
  instagram?: Partial<PlatformMetric>;
  rating?: number;
}): Clip {
  const stats = emptyStats();
  stats.tiktok = withMetric(stats.tiktok, args.tiktok);
  stats.youtube = withMetric(stats.youtube, args.youtube);
  stats.instagram = withMetric(stats.instagram, args.instagram);
  const views =
    (stats.tiktok.views ?? 0) + (stats.youtube.views ?? 0) + (stats.instagram.views ?? 0);
  return {
    id: args.id,
    platform: "tiktok",
    url: null,
    thumbnail_url: null,
    video_url: null,
    video_embed_url: null,
    hook: args.hook ?? args.id,
    caption: null,
    posted_at: args.posted_at,
    views,
    likes: 0,
    comments: 0,
    format: null,
    duration: null,
    music: null,
    rating: args.rating ?? 0,
    wins: 0,
    losses: 0,
    stats,
  };
}
