import type {
  BrandStats,
  ChatMessage,
  ClipInput,
  CronInput,
  JobRun,
  Metric,
  Summary,
} from "./types";

type SeededClip = ClipInput & { rating: number | null };

/** Bucharest wall-clock time (UTC+2 in December) to ISO. */
function bucharestIso(local: string): string {
  return new Date(`${local}:00+02:00`).toISOString();
}

/**
 * Real data as reported on 2026-12-15 05:50, Bucharest time.
 * Every clip was posted on TikTok, YouTube Shorts and Instagram.
 * Instagram view numbers do not exist yet and stay null.
 */
export function seedClips(): SeededClip[] {
  return [
    {
      id: "clip_2026-12-14_1022",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "aternos: 4 hours queue / pilaris: you are in",
      caption: null,
      posted_at: bucharestIso("2026-12-14T10:22"),
      format: "ArchivoBlack+mc2",
      duration: 12,
      music: null,
      views_tt: 320,
      views_shorts: null,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-14_1311",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "aternos puts you behind 200 players / zero queue",
      caption: null,
      posted_at: bucharestIso("2026-12-14T13:11"),
      format: "Anton+shad",
      duration: 10,
      music: null,
      views_tt: 313,
      views_shorts: 1000,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-14_1625",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "9 pm the boys are on / aternos went to sleep",
      caption: null,
      posted_at: bucharestIso("2026-12-14T16:25"),
      format: "story+ArchivoBlack",
      duration: 8,
      music: null,
      views_tt: 581,
      views_shorts: 432,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-14_1950",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "2 am they built a base without you",
      caption: null,
      posted_at: bucharestIso("2026-12-14T19:50"),
      format: "meme-Anton+shad",
      duration: 8,
      music: null,
      views_tt: 199,
      views_shorts: 232,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-13_1920",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "everything free. no card, no ads, no queue",
      caption: null,
      posted_at: bucharestIso("2026-12-13T19:20"),
      format: "v15",
      duration: 12,
      music: null,
      views_tt: 612,
      views_shorts: 83,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-13_1321",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "aternos vs pilaris: 4 hours queue vs instant",
      caption: null,
      posted_at: bucharestIso("2026-12-13T13:21"),
      format: "v15",
      duration: 12,
      music: null,
      views_tt: 543,
      views_shorts: 1002,
      views_ig: null,
      rating: null,
    },
    {
      id: "clip_2026-12-12_1945",
      platform: "tiktok",
      url: null,
      thumbnail_url: null,
      hook: "your server died at 2 am? ours didn't",
      caption: null,
      posted_at: bucharestIso("2026-12-12T19:45"),
      format: "v15",
      duration: 8,
      music: null,
      views_tt: 680,
      views_shorts: 1200,
      views_ig: null,
      rating: null,
    },
  ];
}

/**
 * Daily view totals by post date, taken from performance.csv.
 * Instagram has no numbers yet, so it has no rows.
 */
export function seedMetrics(): Metric[] {
  return [
    { date: "2026-12-12", platform: "tiktok", views: 680 },
    { date: "2026-12-12", platform: "youtube", views: 1200 },
    { date: "2026-12-13", platform: "tiktok", views: 1155 },
    { date: "2026-12-13", platform: "youtube", views: 1085 },
    { date: "2026-12-14", platform: "tiktok", views: 1413 },
    { date: "2026-12-14", platform: "youtube", views: 1664 },
  ];
}

/** Real scheduled jobs. All times are Europe/Bucharest. No run history yet. */
export function seedCrons(): CronInput[] {
  const unknown = { last_run: null, next_run: null, status: "unknown" as const };
  return [
    {
      id: "trend-check",
      name: "Trend check + clip plan",
      cron: "45 8 * * *",
      label: "Check trends and plan the clips for the day",
      ...unknown,
    },
    {
      id: "clip-post-1015",
      name: "Clip post",
      cron: "15 10 * * *",
      label: "Post a clip to TikTok, Shorts and Instagram",
      ...unknown,
    },
    {
      id: "clip-post-1305",
      name: "Clip post",
      cron: "5 13 * * *",
      label: "Post a clip to TikTok, Shorts and Instagram",
      ...unknown,
    },
    {
      id: "clip-post-1620",
      name: "Clip post",
      cron: "20 16 * * *",
      label: "Post a clip to TikTok, Shorts and Instagram",
      ...unknown,
    },
    {
      id: "clip-post-1940",
      name: "Clip post",
      cron: "40 19 * * *",
      label: "Post a clip to TikTok, Shorts and Instagram",
      ...unknown,
    },
    {
      id: "ig-post-2020",
      name: "Instagram post",
      cron: "20 20 * * *",
      label: "Post the clip to Instagram only",
      ...unknown,
    },
    {
      id: "stats-sync",
      name: "TikTok + Shorts stats",
      cron: "35 22 * * *",
      label: "Pull TikTok and Shorts view counts",
      ...unknown,
    },
    {
      id: "daily-analysis",
      name: "Daily clip analysis",
      cron: "45 22 * * *",
      label: "Write the daily note and update the playbook",
      ...unknown,
    },
    {
      id: "reddit-pilaris",
      name: "Reddit Pilaris",
      cron: "25 12 * * *",
      label: "Daily replies on Reddit",
      ...unknown,
    },
    {
      id: "users-oracle",
      name: "Pilaris users + Oracle A1",
      cron: "*/20 * * * *",
      label: "Refresh Pilaris user and server counts, Oracle A1",
      ...unknown,
    },
  ];
}

export function seedRuns(): Array<Omit<JobRun, "id">> {
  return [];
}

export function seedVotes(): Array<{ winnerId: string; loserId: string }> {
  return [];
}

export function seedSummaries(): Summary[] {
  return [
    {
      date: "2026-12-14",
      text: "4 clips posted on 14 Dec. TikTok: 581, 313, 320 and 199 views. Shorts: 1.0K, 432 and 232 views; the 10:22 clip has no Shorts number yet. Best angle: night / Aternos is asleep. On TikTok, 8s beats 10-12s. Shorts brings more views than TikTok. Instagram has no view numbers yet.",
    },
  ];
}

export function seedMessages(): Array<Omit<ChatMessage, "id">> {
  return [];
}

export function seedStats(): BrandStats {
  // Legacy fallback only: live console pushes (ingest `console`) replace
  // these numbers as soon as the VPS push lands.
  return { users: 60, servers: 17, players: null, source: null, updated_at: new Date().toISOString() };
}
