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

export type Clip = {
  id: string;
  platform: Platform;
  url: string | null;
  thumbnail_url: string | null;
  hook: string;
  caption: string | null;
  posted_at: string;
  views: number;
  likes: number;
  comments: number;
  format: string | null;
  duration: number | null;
  music: string | null;
  rating: number;
  wins: number;
  losses: number;
  /** Views per channel. `null` means no number has arrived yet. */
  views_by_platform: Record<Platform, number | null>;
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
  /** Per-channel view counts. Send null to clear one back to "no data yet". */
  views_tt?: number | null;
  views_shorts?: number | null;
  views_ig?: number | null;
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

export type ChatMessage = {
  id: number;
  thread_id: string;
  sender: "owner" | "assistant";
  text: string;
  status: string;
  created_at: string;
};

export type BrandStats = {
  users: number;
  servers: number;
  updated_at: string;
};

export type JobRun = {
  id: number;
  cron_id: string;
  status: string;
  output: string;
  ran_at: string;
};

export type IngestBody = {
  clips?: ClipInput[];
  metrics?: MetricInput[];
  crons?: CronInput[];
  summary?: { date?: string; text: string };
  reply?: { thread_id?: string; text: string };
  stats?: { users?: number; servers?: number };
};

export function isPlatform(value: unknown): value is Platform {
  return value === "tiktok" || value === "youtube" || value === "instagram";
}
