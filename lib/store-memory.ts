import {
  seedClips,
  seedCrons,
  seedMetrics,
  seedRuns,
  seedStats,
  seedSummaries,
  seedVotes,
} from "./seed";
import type { AccountStatsMap, ReplyResult, Store, TaskResult } from "./store";
import { bucharestToday } from "./format";
import { mergeReview } from "./reviews";
import { hourlyConsoleHistory } from "./console";
import { cloneDiscordSnapshot, mergeDiscordSnapshot } from "./discord";
import type {
  AccountStats,
  BrandStats,
  ChatMessage,
  Clip,
  ClipInput,
  ClipReview,
  ClipStatInput,
  ConsoleSnapshot,
  CronJob,
  DiscordSnapshot,
  FunnelSnapshot,
  IngestBody,
  JobRun,
  Metric,
  Platform,
  PlatformStats,
  Summary,
  Task,
} from "./types";
import { emptyStats, isPlatform, METRIC_KEYS } from "./types";

type Row = {
  id: string;
  platform: Platform;
  url: string | null;
  thumbnail_url: string | null;
  video_url: string | null;
  video_embed_url: string | null;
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
  stats: PlatformStats;
};

type Vote = { winnerId: string; loserId: string };

function cloneStats(stats: PlatformStats): PlatformStats {
  return {
    tiktok: { ...stats.tiktok },
    youtube: { ...stats.youtube },
    instagram: { ...stats.instagram },
  };
}

function totalViews(stats: PlatformStats): number {
  let total = 0;
  for (const metric of Object.values(stats)) total += metric.views ?? 0;
  return total;
}

function applyStat(stats: PlatformStats, input: ClipStatInput): void {
  const metric = stats[input.platform];
  for (const key of METRIC_KEYS) {
    if (input[key] !== undefined) metric[key] = input[key] ?? null;
  }
}

function cloneClip(input: ClipInput & { rating?: number | null }): Row {
  const stats = emptyStats();
  const legacy: Array<[Platform, number | null | undefined]> = [
    ["tiktok", input.views_tt],
    ["youtube", input.views_shorts],
    ["instagram", input.views_ig],
  ];
  for (const [platform, value] of legacy) {
    if (value !== undefined) stats[platform].views = value;
  }
  for (const stat of input.stats ?? []) applyStat(stats, stat);
  return {
    id: input.id,
    platform: input.platform ?? "tiktok",
    url: input.url ?? null,
    thumbnail_url: input.thumbnail_url ?? null,
    video_url: input.video_url ?? null,
    video_embed_url: input.video_embed_url ?? null,
    hook: input.hook ?? "",
    caption: input.caption ?? null,
    posted_at: input.posted_at ?? new Date().toISOString(),
    views: totalViews(stats),
    likes: input.likes ?? 0,
    comments: input.comments ?? 0,
    format: input.format ?? null,
    duration: input.duration ?? null,
    music: input.music ?? null,
    rating: input.rating ?? 0,
    stats,
  };
}

function emptyAccount(platform: Platform): AccountStats {
  return {
    platform,
    followers: null,
    total_views: null,
    total_likes: null,
    updated_at: new Date().toISOString(),
  };
}

export function createMemoryStore(): Store {
  let clips: Row[] = [];
  let votes: Vote[] = [];
  let metrics: Metric[] = [];
  let crons: CronJob[] = [];
  let runs: JobRun[] = [];
  let summaries: Summary[] = [];
  let stats: BrandStats = {
    users: null,
    servers: null,
    players: null,
    source: null,
    updated_at: new Date().toISOString(),
  };
  let consoleSnapshots: ConsoleSnapshot[] = [];
  let discordSnapshot: DiscordSnapshot | null = null;
  let chat: ChatMessage[] = [];
  let chatId = 1;
  let tasks: Task[] = [];
  let taskId = 1;
  let accounts: Record<Platform, AccountStats | null> = {
    tiktok: null,
    youtube: null,
    instagram: null,
  };
  let funnelSnapshots: FunnelSnapshot[] = [];
  let reviews: ClipReview[] = [];

  function withRecord(clip: Row): Clip {
    return {
      ...clip,
      stats: cloneStats(clip.stats),
      rating: clip.rating,
      wins: votes.filter((vote) => vote.winnerId === clip.id).length,
      losses: votes.filter((vote) => vote.loserId === clip.id).length,
    };
  }

  const store: Store = {
    async init() {
      clips = seedClips().map(cloneClip);
      metrics = seedMetrics();
      crons = seedCrons().map((cron) => ({
        id: cron.id,
        name: cron.name ?? "",
        cron: cron.cron ?? "",
        label: cron.label ?? "",
        last_run: cron.last_run ?? null,
        next_run: cron.next_run ?? null,
        status: cron.status ?? "ok",
      }));
      runs = seedRuns().map((run, index) => ({ ...run, id: index + 1 }));
      summaries = seedSummaries();
      stats = seedStats();
      chat = [];
      chatId = 1;
      tasks = [];
      taskId = 1;
      votes = seedVotes();
      accounts = { tiktok: null, youtube: null, instagram: null };
      funnelSnapshots = [];
      reviews = [];
      consoleSnapshots = [];
      discordSnapshot = null;
    },

    async listClips() {
      return clips
        .map(withRecord)
        .sort((a, b) => new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime());
    },

    async getClip(id) {
      const clip = clips.find((entry) => entry.id === id);
      return clip ? withRecord(clip) : null;
    },

    async rateClip(id, rating) {
      const clip = clips.find((entry) => entry.id === id);
      if (!clip) return null;
      clip.rating = Math.min(5, Math.max(1, Math.round(rating)));
      return withRecord(clip);
    },

    async recordVote(winnerId, loserId) {
      if (winnerId === loserId) return false;
      if (!clips.some((clip) => clip.id === winnerId)) return false;
      if (!clips.some((clip) => clip.id === loserId)) return false;
      votes.push({ winnerId, loserId });
      return true;
    },

    async listMetrics() {
      return [...metrics].sort((a, b) => a.date.localeCompare(b.date));
    },

    async listCrons() {
      return [...crons].sort((a, b) => {
        const left = a.next_run ? new Date(a.next_run).getTime() : Number.MAX_SAFE_INTEGER;
        const right = b.next_run ? new Date(b.next_run).getTime() : Number.MAX_SAFE_INTEGER;
        return left - right;
      });
    },

    async listRuns(limit) {
      return [...runs]
        .sort((a, b) => new Date(b.ran_at).getTime() - new Date(a.ran_at).getTime())
        .slice(0, limit);
    },

    async listSummaries() {
      return [...summaries].sort((a, b) => b.date.localeCompare(a.date));
    },

    async getStats() {
      return stats;
    },

    async getAccountStats(): Promise<AccountStatsMap> {
      return {
        tiktok: accounts.tiktok ? { ...accounts.tiktok } : null,
        youtube: accounts.youtube ? { ...accounts.youtube } : null,
        instagram: accounts.instagram ? { ...accounts.instagram } : null,
      };
    },

    async listFunnel() {
      return funnelSnapshots
        .map((snapshot) => ({ ...snapshot }))
        .sort((a, b) => a.date.localeCompare(b.date));
    },

    async getConsole() {
      const latest = consoleSnapshots[consoleSnapshots.length - 1];
      return latest ? { ...latest } : null;
    },

    async listConsoleHistory() {
      return hourlyConsoleHistory(consoleSnapshots).map((point) => ({
        users: point.users,
        servers: point.servers,
        players: point.players,
        captured_at: point.captured_at,
        updated_at: point.captured_at,
      }));
    },

    async getDiscord() {
      return discordSnapshot ? cloneDiscordSnapshot(discordSnapshot) : null;
    },

    async listChat(afterId) {
      return chat.filter((message) => message.id > afterId).sort((a, b) => a.id - b.id);
    },

    async addOwnerMessage(body) {
      const created: ChatMessage = {
        id: chatId++,
        role: "owner",
        body,
        created_at: new Date().toISOString(),
        status: "pending",
        answered_at: null,
        reply_to: null,
      };
      chat.push(created);
      return { ...created };
    },

    async addBuffyMessage(body) {
      const pending = chat.find((message) => message.role === "owner" && message.status === "pending");
      if (pending) {
        const result = await store.replyToChat(pending.id, body);
        if (result.ok && result.reply) return result.reply;
      }
      const created: ChatMessage = {
        id: chatId++,
        role: "buffy",
        body,
        created_at: new Date().toISOString(),
        status: "answered",
        answered_at: new Date().toISOString(),
        reply_to: null,
      };
      chat.push(created);
      return { ...created };
    },

    async replyToChat(messageId, body): Promise<ReplyResult> {
      const target = chat.find((message) => message.id === messageId);
      if (!target || target.role !== "owner") return { ok: false, reason: "not_found" };
      if (target.status === "answered") {
        const existing = chat.find((message) => message.reply_to === messageId) ?? null;
        return { ok: true, reply: existing ? { ...existing } : null, already: true };
      }
      const now = new Date().toISOString();
      const reply: ChatMessage = {
        id: chatId++,
        role: "buffy",
        body,
        created_at: now,
        status: "answered",
        answered_at: now,
        reply_to: messageId,
      };
      chat.push(reply);
      target.status = "answered";
      target.answered_at = now;
      return { ok: true, reply: { ...reply }, already: false };
    },

    async listPendingChat() {
      return chat
        .filter((message) => message.role === "owner" && message.status === "pending")
        .sort((a, b) => a.id - b.id);
    },

    async listTasks(limit) {
      return [...tasks].sort((a, b) => b.id - a.id).slice(0, limit);
    },

    async addTask(body) {
      const created: Task = {
        id: taskId++,
        body,
        status: "pending",
        result: null,
        created_at: new Date().toISOString(),
        done_at: null,
      };
      tasks.push(created);
      return { ...created };
    },

    async listPendingTasks() {
      return tasks.filter((task) => task.status === "pending").sort((a, b) => a.id - b.id);
    },

    async completeTask(id, result): Promise<TaskResult> {
      const target = tasks.find((task) => task.id === id);
      if (!target) return { ok: false, reason: "not_found" };
      if (target.status === "done") return { ok: true, task: { ...target }, already: true };
      target.status = "done";
      target.result = result;
      target.done_at = new Date().toISOString();
      return { ok: true, task: { ...target }, already: false };
    },

    async getReview(clipKey) {
      const found = reviews.find((review) => review.clip_key === clipKey);
      return found ? { ...found, platforms: [...found.platforms] } : null;
    },

    async listReviews(limit) {
      return reviews
        .map((review) => ({ ...review, platforms: [...review.platforms] }))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, Math.min(500, Math.max(1, limit)));
    },

    async upsertReview(input) {
      const existing = reviews.find((review) => review.clip_key === input.clip_key) ?? null;
      const merged = mergeReview(existing, input, new Date().toISOString());
      reviews = [merged, ...reviews.filter((review) => review.clip_key !== input.clip_key)];
      return { ...merged, platforms: [...merged.platforms] };
    },

    async ingest(body: IngestBody) {
      const report = {
        clips: { created: 0, updated: 0 },
        clip_stats: 0,
        accounts: { created: 0, updated: 0 },
        metrics: { created: 0, updated: 0 },
        crons: { created: 0, updated: 0 },
        summary: null as "created" | "updated" | null,
        reply: null as { id: number } | null,
        stats: false,
        funnel: null as "created" | "updated" | null,
        console: false,
        discord: false,
      };

      for (const input of body.clips ?? []) {
        const existing = clips.find((clip) => clip.id === input.id);
        const legacy: Array<[Platform, number | null | undefined]> = [
          ["tiktok", input.views_tt],
          ["youtube", input.views_shorts],
          ["instagram", input.views_ig],
        ];
        const hasChannelInput =
          Boolean(input.stats && input.stats.length > 0) || legacy.some(([, value]) => value !== undefined);

        if (existing) {
          const next: Row = { ...existing, stats: cloneStats(existing.stats) };
          if (input.platform !== undefined) next.platform = input.platform;
          if (input.url !== undefined) next.url = input.url;
          if (input.thumbnail_url !== undefined) next.thumbnail_url = input.thumbnail_url;
          if (input.video_url !== undefined) next.video_url = input.video_url;
          if (input.video_embed_url !== undefined) next.video_embed_url = input.video_embed_url;
          if (input.hook !== undefined) next.hook = input.hook;
          if (input.caption !== undefined) next.caption = input.caption;
          if (input.posted_at !== undefined) next.posted_at = input.posted_at;
          if (input.likes !== undefined) next.likes = input.likes;
          if (input.comments !== undefined) next.comments = input.comments;
          if (input.format !== undefined) next.format = input.format;
          if (input.duration !== undefined) next.duration = input.duration;
          if (input.music !== undefined) next.music = input.music;
          for (const [platform, value] of legacy) {
            if (value !== undefined) next.stats[platform].views = value;
          }
          for (const stat of input.stats ?? []) applyStat(next.stats, stat);
          next.views = totalViews(next.stats);
          if (input.views !== undefined && !hasChannelInput) next.views = input.views;
          Object.assign(existing, next);
          report.clips.updated += 1;
        } else {
          const created = cloneClip(input);
          if (input.views !== undefined && !hasChannelInput) created.views = input.views;
          clips.push(created);
          report.clips.created += 1;
        }
        if (hasChannelInput) report.clip_stats += 1;
      }

      for (const account of body.accounts ?? []) {
        const current = accounts[account.platform];
        const base: AccountStats = current ? { ...current } : emptyAccount(account.platform);
        if (account.followers !== undefined) base.followers = account.followers;
        if (account.total_views !== undefined) base.total_views = account.total_views;
        if (account.total_likes !== undefined) base.total_likes = account.total_likes;
        base.updated_at = new Date().toISOString();
        accounts[account.platform] = base;
        if (current) report.accounts.updated += 1;
        else report.accounts.created += 1;
      }

      for (const input of body.metrics ?? []) {
        const existing = metrics.find(
          (metric) => metric.date === input.date && metric.platform === input.platform,
        );
        if (existing) {
          existing.views = input.views;
          report.metrics.updated += 1;
        } else {
          metrics.push({ ...input });
          report.metrics.created += 1;
        }
      }

      for (const input of body.crons ?? []) {
        const existing = crons.find((cron) => cron.id === input.id);
        if (existing) {
          if (input.name !== undefined) existing.name = input.name;
          if (input.cron !== undefined) existing.cron = input.cron;
          if (input.label !== undefined) existing.label = input.label;
          if (input.last_run !== undefined) existing.last_run = input.last_run;
          if (input.next_run !== undefined) existing.next_run = input.next_run;
          if (input.status !== undefined) existing.status = input.status;
          report.crons.updated += 1;
        } else {
          crons.push({
            id: input.id,
            name: input.name ?? input.id,
            cron: input.cron ?? "",
            label: input.label ?? "",
            last_run: input.last_run ?? null,
            next_run: input.next_run ?? null,
            status: input.status ?? "ok",
          });
          report.crons.created += 1;
        }
      }

      if (body.summary) {
        const date = body.summary.date ?? new Date().toISOString().slice(0, 10);
        const existing = summaries.find((summary) => summary.date === date);
        if (existing) {
          existing.text = body.summary.text;
          report.summary = "updated";
        } else {
          summaries.push({ date, text: body.summary.text });
          report.summary = "created";
        }
      }

      if (body.reply) {
        const message = await store.addBuffyMessage(body.reply.text);
        report.reply = { id: message.id };
      }

      if (body.stats) {
        if (body.stats.users !== undefined) stats.users = body.stats.users;
        if (body.stats.servers !== undefined) stats.servers = body.stats.servers;
        stats.updated_at = new Date().toISOString();
        report.stats = true;
      }

      if (body.console) {
        const capturedAt = body.console.captured_at ?? new Date().toISOString();
        const previous = consoleSnapshots[consoleSnapshots.length - 1] ?? null;
        const snapshot: ConsoleSnapshot = {
          users: body.console.users ?? previous?.users ?? stats.users,
          servers: body.console.servers ?? previous?.servers ?? stats.servers,
          players:
            body.console.players !== undefined
              ? body.console.players
              : (previous?.players ?? stats.players ?? null),
          captured_at: capturedAt,
          updated_at: capturedAt,
        };
        consoleSnapshots.push(snapshot);
        if (body.console.users !== undefined) stats.users = body.console.users;
        if (body.console.servers !== undefined) stats.servers = body.console.servers;
        if (body.console.players !== undefined) stats.players = body.console.players;
        stats.source = "console";
        stats.updated_at = capturedAt;
        report.console = true;
      }

      if (body.discord) {
        discordSnapshot = mergeDiscordSnapshot(
          discordSnapshot,
          body.discord,
          new Date().toISOString(),
        );
        report.discord = true;
      }

      if (body.funnel) {
        const date = body.funnel.date ?? bucharestToday();
        const existing = funnelSnapshots.find((snapshot) => snapshot.date === date);
        const snapshot: FunnelSnapshot = {
          date,
          users_total: body.funnel.users_total,
          users_with_server: body.funnel.users_with_server,
          servers_total: body.funnel.servers_total,
          updated_at: new Date().toISOString(),
        };
        if (existing) {
          Object.assign(existing, snapshot);
          report.funnel = "updated";
        } else {
          funnelSnapshots.push(snapshot);
          report.funnel = "created";
        }
      }

      return report;
    },
  };

  return store;
}

export function normalisePlatform(value: string): Platform {
  return isPlatform(value) ? value : "tiktok";
}
