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

function hoursAgo(hours: number, now = Date.now()): string {
  return new Date(now - hours * 3600_000).toISOString();
}

function daysAgo(days: number, now = Date.now()): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function atUtcHour(daysOffset: number, hour: number, minute = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysOffset);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString();
}

export function seedClips(): SeededClip[] {
  return [
    {
      id: "clip_float_base",
      platform: "tiktok",
      url: "https://www.tiktok.com/@pilaris/video/float-base",
      thumbnail_url: "/thumbs/floating-base.svg",
      hook: "I built a floating base with 200 blocks of glass",
      caption: "Part 1 of the sky island series. Spawn tour next.",
      posted_at: hoursAgo(5),
      views: 84200,
      likes: 12400,
      comments: 486,
      format: "Build timelapse",
      duration: 34,
      music: "C418 - Sweden (slowed)",
      rating: 5,
    },
    {
      id: "clip_redstone_door",
      platform: "tiktok",
      url: "https://www.tiktok.com/@pilaris/video/redstone-door",
      thumbnail_url: "/thumbs/redstone-room.svg",
      hook: "This redstone door fooled 40 players",
      caption: "Hidden entrance on the survival server.",
      posted_at: hoursAgo(21),
      views: 51200,
      likes: 8100,
      comments: 322,
      format: "Redstone",
      duration: 27,
      music: "phaneron - night drive",
      rating: 4,
    },
    {
      id: "clip_spawn_tour",
      platform: "youtube",
      url: "https://www.youtube.com/shorts/pilaris-spawn",
      thumbnail_url: "/thumbs/spawn-tower.svg",
      hook: "Pilaris spawn in 60 seconds",
      caption: "A quick walk through the new hub.",
      posted_at: hoursAgo(46),
      views: 21400,
      likes: 1900,
      comments: 118,
      format: "Server tour",
      duration: 58,
      music: "origami - rain",
      rating: 4,
    },
    {
      id: "clip_pvp_duel",
      platform: "instagram",
      url: "https://www.instagram.com/reel/pilaris-duel",
      thumbnail_url: "/thumbs/pvp-duel.svg",
      hook: "PvP duel, no armor, one sword",
      caption: "Netherite only. Winner keeps the base.",
      posted_at: hoursAgo(72),
      views: 12800,
      likes: 1450,
      comments: 96,
      format: "PvP",
      duration: 22,
      music: "lofi - block party",
      rating: null,
    },
    {
      id: "clip_hide_players",
      platform: "youtube",
      url: "https://www.youtube.com/shorts/pilaris-hide",
      thumbnail_url: "/thumbs/night-village.svg",
      hook: "How we hide 300 players in one world",
      caption: "The server split explained in 47 seconds.",
      posted_at: hoursAgo(97),
      views: 9800,
      likes: 740,
      comments: 61,
      format: "Explainer",
      duration: 47,
      music: "ambient - caves",
      rating: null,
    },
    {
      id: "clip_rate_spawn",
      platform: "tiktok",
      url: "https://www.tiktok.com/@pilaris/video/rate-spawn",
      thumbnail_url: "/thumbs/spawn-tower.svg",
      hook: "A 15-year-old runs this server. Rate the spawn.",
      caption: "Be honest in the comments.",
      posted_at: hoursAgo(140),
      views: 43600,
      likes: 6300,
      comments: 702,
      format: "Community",
      duration: 19,
      music: "C418 - Sweden",
      rating: 3,
    },
  ];
}

export function seedMetrics(): Metric[] {
  const rows: Array<[Metric["platform"], number[]]> = [
    ["tiktok", [6120, 7480, 8230, 9050, 11240, 9840, 12480]],
    ["youtube", [2100, 2640, 2980, 3410, 3890, 4310, 3940]],
    ["instagram", [640, 820, 980, 1180, 1360, 1420, 1870]],
  ];
  const out: Metric[] = [];
  for (const [platform, series] of rows) {
    series.forEach((views, index) => {
      out.push({ date: daysAgo(6 - index), platform, views });
    });
  }
  return out;
}

export function seedCrons(): CronInput[] {
  return [
    {
      id: "clip-publisher",
      name: "Clip publisher",
      cron: "0 */4 * * *",
      label: "Publish queued clips to every channel",
      last_run: hoursAgo(2),
      next_run: atUtcHour(0, 20),
      status: "ok",
    },
    {
      id: "metrics-sync",
      name: "Metrics sync",
      cron: "*/30 * * * *",
      label: "Pull views, likes and comments",
      last_run: hoursAgo(0.3),
      next_run: new Date(Date.now() + 23 * 60_000).toISOString(),
      status: "ok",
    },
    {
      id: "render-queue",
      name: "Render queue",
      cron: "*/15 * * * *",
      label: "Render vertical cuts and thumbnails",
      last_run: hoursAgo(0.05),
      next_run: new Date(Date.now() + 12 * 60_000).toISOString(),
      status: "running",
    },
    {
      id: "daily-note",
      name: "Daily note",
      cron: "0 21 * * *",
      label: "Write the end-of-day summary",
      last_run: hoursAgo(17),
      next_run: atUtcHour(1, 21),
      status: "ok",
    },
    {
      id: "night-backup",
      name: "Night backup",
      cron: "0 3 * * *",
      label: "Backup worlds and the database",
      last_run: hoursAgo(15),
      next_run: atUtcHour(1, 3),
      status: "failed",
    },
  ];
}

export function seedRuns(): Array<Omit<JobRun, "id">> {
  return [
    {
      cron_id: "render-queue",
      status: "running",
      output: "Rendering clip_sky_part2, 3 of 5 segments ready",
      ran_at: hoursAgo(0.05),
    },
    {
      cron_id: "metrics-sync",
      status: "ok",
      output: "Updated 3 platforms, +2,140 views since last sync",
      ran_at: hoursAgo(0.3),
    },
    {
      cron_id: "clip-publisher",
      status: "ok",
      output: "Published clip_redstone_door to TikTok at 18:00",
      ran_at: hoursAgo(2),
    },
    {
      cron_id: "night-backup",
      status: "failed",
      output: "World archive upload failed: storage quota reached",
      ran_at: hoursAgo(15),
    },
    {
      cron_id: "daily-note",
      status: "ok",
      output: "Wrote the summary for yesterday, 4 sources read",
      ran_at: hoursAgo(17),
    },
    {
      cron_id: "clip-publisher",
      status: "ok",
      output: "Published clip_spawn_tour to Shorts, 21.4k views so far",
      ran_at: hoursAgo(23),
    },
    {
      cron_id: "metrics-sync",
      status: "ok",
      output: "Updated 3 platforms, +1,860 views since last sync",
      ran_at: hoursAgo(24),
    },
    {
      cron_id: "render-queue",
      status: "ok",
      output: "Rendered 4 vertical cuts for the sky island series",
      ran_at: hoursAgo(26),
    },
  ];
}

export function seedSummaries(): Summary[] {
  return [
    {
      date: daysAgo(0),
      text: "TikTok carried the day. The floating-base clip passed 84k views and is still climbing, and the redstone door holds a steady second place. Shorts dipped a little after the spawn tour peaked, so the next upload should go out before 18:00 Bucharest time. Instagram is small but growing faster than last week. One thing to fix: the night backup failed on storage quota, and the render queue is still working through part two.",
    },
    {
      date: daysAgo(1),
      text: "A calm day with no new uploads. Views came mostly from the redstone door and the spawn tour. The best news is retention: average watch time on the door clip is 78 percent, which is the highest this month. The audience is asking for a survival series, not more spawn tours.",
    },
    {
      date: daysAgo(2),
      text: "The spawn tour did well on Shorts but did not travel to TikTok. Comments asked for the seed and the plugin list, so a follow-up explainer makes sense. Metrics sync ran clean all day and the publisher stayed on schedule.",
    },
    {
      date: daysAgo(3),
      text: "Best day of the week before today. The floating-base teaser pulled 11k views in six hours, mostly from the For You page in Romania and Moldova. The PvP duel underperformed on Instagram; the first two seconds were too dark.",
    },
  ];
}

export function seedMessages(): Array<Omit<ChatMessage, "id">> {
  return [
    {
      thread_id: "main",
      sender: "assistant",
      text: "Morning. The render queue is healthy and the floating-base clip is your best performer. Want me to queue a part two with the same opening shot?",
      status: "answered",
      created_at: hoursAgo(9),
    },
    {
      thread_id: "main",
      sender: "owner",
      text: "yes, part 2 with the same hook style. post it at 18:00",
      status: "answered",
      created_at: hoursAgo(8.5),
    },
    {
      thread_id: "main",
      sender: "assistant",
      text: "Queued for 18:00 Bucharest time. I kept the first three seconds identical and cut the build section to 22 seconds. The night backup still needs attention: storage is full.",
      status: "answered",
      created_at: hoursAgo(8.4),
    },
  ];
}

export function seedStats(): BrandStats {
  return { users: 412, servers: 86, updated_at: hoursAgo(0.3) };
}
