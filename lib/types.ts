export const PLATFORMS = ["tiktok", "youtube", "instagram"] as const;

export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  tiktok: "TikTok",
  youtube: "YouTube Shorts",
  instagram: "Instagram",
};

export const PLATFORM_SHORT: Record<Platform, string> = {
  tiktok: "TT",
  youtube: "YT",
  instagram: "IG",
};

/** Names accepted on ingest for each channel. "shorts" is the stored youtube channel. */
export function normalizePlatform(value: unknown): Platform | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  if (key === "tiktok" || key === "tt") return "tiktok";
  if (key === "youtube" || key === "yt" || key === "shorts" || key === "youtube_shorts") return "youtube";
  if (key === "instagram" || key === "ig") return "instagram";
  return null;
}

export function isPlatform(value: unknown): value is Platform {
  return value === "tiktok" || value === "youtube" || value === "instagram";
}

/** Per-channel numbers for one clip. Every field is nullable: null = no data yet. */
export type PlatformMetric = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  reach: number | null;
  impressions: number | null;
};

export type PlatformStats = Record<Platform, PlatformMetric>;

export function emptyMetric(): PlatformMetric {
  return { views: null, likes: null, comments: null, shares: null, saves: null, reach: null, impressions: null };
}

export function emptyStats(): PlatformStats {
  return { tiktok: emptyMetric(), youtube: emptyMetric(), instagram: emptyMetric() };
}

export const METRIC_KEYS = [
  "views",
  "likes",
  "comments",
  "shares",
  "saves",
  "reach",
  "impressions",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export type Clip = {
  id: string;
  platform: Platform;
  url: string | null;
  thumbnail_url: string | null;
  /** Public mp4 URL. When set, the clip card shows a play button and a native player. */
  video_url: string | null;
  /** Optional public watch link (YouTube Shorts, TikTok, Instagram). */
  video_embed_url: string | null;
  hook: string;
  caption: string | null;
  posted_at: string;
  /** Sum of the known per-channel view counts. */
  views: number;
  likes: number;
  comments: number;
  format: string | null;
  duration: number | null;
  music: string | null;
  rating: number;
  wins: number;
  losses: number;
  stats: PlatformStats;
};

/** One channel's numbers for one clip, as accepted by ingest. */
export type ClipStatInput = {
  platform: Platform;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  reach?: number | null;
  impressions?: number | null;
};

/** Shape accepted by the ingest endpoint. Only `id` is required. */
export type ClipInput = {
  id: string;
  platform?: Platform;
  url?: string | null;
  thumbnail_url?: string | null;
  hook?: string;
  caption?: string | null;
  posted_at?: string;
  views?: number;
  likes?: number;
  comments?: number;
  format?: string | null;
  duration?: number | null;
  music?: string | null;
  /** Legacy single-channel shortcuts. They write the `views` field of that channel. */
  views_tt?: number | null;
  views_shorts?: number | null;
  views_ig?: number | null;
  /** Per-channel numbers. Entries are merged into the stored row for that channel. */
  stats?: ClipStatInput[];
  /** External https image URL. Stored in thumbnail_url. */
  thumb_url?: string | null;
  /** Base64 image (jpeg, png or webp). Stored as a data URL in thumbnail_url. */
  thumb_b64?: string;
  thumb_mime?: string;
  /** Public mp4 URL for the in-page player. */
  video_url?: string | null;
  /** Optional public watch link (YouTube Shorts, TikTok, Instagram). */
  video_embed_url?: string | null;
};

export type Metric = {
  date: string;
  platform: Platform;
  views: number;
};

export type MetricInput = {
  date: string;
  platform: Platform;
  views: number;
};

export type CronStatus = "ok" | "failed" | "running" | "unknown";

export type CronJob = {
  id: string;
  name: string;
  cron: string;
  label: string;
  last_run: string | null;
  next_run: string | null;
  status: CronStatus;
};

export type CronInput = {
  id: string;
  name?: string;
  cron?: string;
  label?: string;
  last_run?: string | null;
  next_run?: string | null;
  status?: CronStatus;
};

export type Summary = {
  date: string;
  text: string;
};

export type ChatRole = "owner" | "buffy";
export type ChatStatus = "pending" | "answered";

export type ChatMessage = {
  id: number;
  role: ChatRole;
  body: string;
  created_at: string;
  /** An owner message is pending until Buffy replies. Buffy messages are always answered. */
  status: ChatStatus;
  answered_at: string | null;
  /** Id of the owner message this Buffy reply answers. */
  reply_to: number | null;
};

export type TaskStatus = "pending" | "done";

export type Task = {
  id: number;
  body: string;
  status: TaskStatus;
  result: string | null;
  created_at: string;
  done_at: string | null;
};

/** Brand totals. Null means no data yet (never shown as a fake 0). */
export type BrandStats = {
  users: number | null;
  servers: number | null;
  /** Hosted players when the console push can obtain them, otherwise null/absent. */
  players?: number | null;
  /** Where the numbers came from (e.g. "console"), or null for legacy stats. */
  source?: string | null;
  updated_at: string;
};

/** Live Pterodactyl panel numbers pushed from the VPS every 2 minutes. */
export type ConsoleSnapshot = {
  users: number | null;
  servers: number | null;
  players: number | null;
  /** ISO time the VPS captured these numbers. */
  captured_at: string;
  updated_at: string;
};

/** Shape accepted by ingest for `console`. Any subset; at least one count required. */
export type ConsoleInput = {
  users?: number;
  servers?: number;
  players?: number | null;
  captured_at?: string;
};

/** One hourly point of console history (latest snapshot in that hour). */
export type ConsoleHourlyPoint = {
  /** Hour bucket key, YYYY-MM-DDTHH (UTC). */
  hour: string;
  captured_at: string;
  users: number | null;
  servers: number | null;
  players: number | null;
};

export type DiscordEventKind = "join" | "leave";

export type DiscordDay = {
  date: string;
  joins: number;
  leaves: number;
};

export type DiscordRecentEvent = {
  username: string;
  event: DiscordEventKind;
  /** ISO timestamp of the join/leave. */
  at: string;
};

/** Latest Discord snapshot stored by the dashboard. Every count is null until pushed. */
export type DiscordSnapshot = {
  members: number | null;
  joins_today: number | null;
  leaves_today: number | null;
  net_today: number | null;
  /** Last 14 days, oldest first (filled by discordSeries when ingested). */
  days: DiscordDay[];
  recent_events: DiscordRecentEvent[];
  updated_at: string;
};

/** Shape accepted by ingest for `discord`. Any subset; at least one field required. */
export type DiscordInput = {
  members?: number | null;
  joins_today?: number;
  leaves_today?: number;
  net_today?: number;
  days?: DiscordDay[];
  recent_events?: DiscordRecentEvent[];
};

/** Account-level numbers per channel. Every field is nullable. */
export type AccountStats = {
  platform: Platform;
  followers: number | null;
  total_views: number | null;
  total_likes: number | null;
  updated_at: string;
};

export type AccountInput = {
  platform: Platform;
  followers?: number | null;
  total_views?: number | null;
  total_likes?: number | null;
};

export type JobRun = {
  id: number;
  cron_id: string;
  status: string;
  output: string;
  ran_at: string;
};

/** One daily conversion-funnel snapshot (accounts created -> accounts with a server). */
export type FunnelSnapshot = {
  date: string;
  users_total: number;
  users_with_server: number;
  servers_total: number;
  updated_at: string;
};

/** Shape accepted by ingest for the funnel. `date` defaults to today when absent. */
export type FunnelInput = {
  date?: string;
  users_total: number;
  users_with_server: number;
  servers_total: number;
};

/** Star-review categories for one clip, in form order. */
export const REVIEW_CATEGORIES = ["hook", "sound", "visuals", "text", "pacing"] as const;

export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number];

/**
 * One owner's detailed review of one clip (keyed by `clip_key`: the saved
 * clip id, or the stable live-feed id such as `live-ig-<code>` for clips
 * that exist only in the live feed). Every score is null until rated.
 */
export type ClipReview = {
  clip_key: string;
  clip_id: string;
  title: string;
  /** Primary platform of the clip when the client reported one. */
  platform: Platform | null;
  /** Every channel that had data for the clip at save time. */
  platforms: Platform[];
  posted_at: string | null;
  hook_score: number | null;
  sound_score: number | null;
  visuals_score: number | null;
  text_score: number | null;
  pacing_score: number | null;
  /** Separate overall star score, or the rounded category average when not set directly. */
  overall_score: number | null;
  note: string;
  created_at: string;
  updated_at: string;
};

/**
 * A validated review write. `undefined` leaves the stored field untouched,
 * `null` clears a score, a number sets it. Produced by lib/reviews.ts.
 */
export type ClipReviewInput = {
  clip_key: string;
  clip_id?: string;
  title?: string;
  platform?: Platform | null;
  platforms?: Platform[];
  posted_at?: string | null;
  hook_score?: number | null;
  sound_score?: number | null;
  visuals_score?: number | null;
  text_score?: number | null;
  pacing_score?: number | null;
  overall_score?: number | null;
  note?: string;
};

export type IngestBody = {
  clips?: ClipInput[];
  accounts?: AccountInput[];
  metrics?: MetricInput[];
  crons?: CronInput[];
  summary?: { date?: string; text: string };
  reply?: { thread_id?: string; text: string };
  stats?: { users?: number; servers?: number };
  funnel?: FunnelInput;
  console?: ConsoleInput;
  discord?: DiscordInput;
};
