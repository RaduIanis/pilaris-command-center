import {
  seedClips,
  seedCrons,
  seedMessages,
  seedMetrics,
  seedRuns,
  seedStats,
  seedSummaries,
  seedVotes,
} from "./seed";
import type { Store } from "./store";
import type {
  BrandStats,
  ChatMessage,
  Clip,
  ClipInput,
  CronJob,
  IngestBody,
  JobRun,
  Metric,
  Platform,
  Summary,
} from "./types";
import { isPlatform } from "./types";

type Row = {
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
  tt_views: number | null;
  shorts_views: number | null;
  ig_views: number | null;
};

type Vote = { winnerId: string; loserId: string };

function cloneClip(input: ClipInput & { rating?: number | null }): Row {
  const tt = input.views_tt ?? null;
  const shorts = input.views_shorts ?? null;
  const ig = input.views_ig ?? null;
  const channelTotal = (tt ?? 0) + (shorts ?? 0) + (ig ?? 0);
  return {
    id: input.id,
    platform: input.platform ?? "tiktok",
    url: input.url ?? null,
    thumbnail_url: input.thumbnail_url ?? null,
    hook: input.hook ?? "",
    caption: input.caption ?? null,
    posted_at: input.posted_at ?? new Date().toISOString(),
    views: input.views ?? channelTotal,
    likes: input.likes ?? 0,
    comments: input.comments ?? 0,
    format: input.format ?? null,
    duration: input.duration ?? null,
    music: input.music ?? null,
    rating: input.rating ?? 0,
    tt_views: tt,
    shorts_views: shorts,
    ig_views: ig,
  };
}

export function createMemoryStore(): Store {
  let clips: Row[] = [];
  let votes: Vote[] = [];
  let metrics: Metric[] = [];
  let crons: CronJob[] = [];
  let runs: JobRun[] = [];
  let summaries: Summary[] = [];
  let stats: BrandStats = { users: 0, servers: 0, updated_at: new Date().toISOString() };
  let messages: ChatMessage[] = [];
  let messageId = 1;

  function withRecord(clip: Row): Clip {
    return {
      ...clip,
      rating: clip.rating,
      wins: votes.filter((vote) => vote.winnerId === clip.id).length,
      losses: votes.filter((vote) => vote.loserId === clip.id).length,
      views_by_platform: {
        tiktok: clip.tt_views,
        youtube: clip.shorts_views,
        instagram: clip.ig_views,
      },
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
      messages = seedMessages().map((message) => ({
        ...message,
        status: message.status,
        id: messageId++,
      }));
      votes = seedVotes();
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

    async listMessages(afterId) {
      return messages.filter((message) => message.id > afterId);
    },

    async addMessage(input) {
      const created: ChatMessage = {
        id: messageId++,
        thread_id: input.threadId,
        sender: input.sender,
        text: input.text,
        status: input.status ?? (input.sender === "owner" ? "open" : "answered"),
        created_at: new Date().toISOString(),
      };
      messages.push(created);
      return created;
    },

    async ingest(body: IngestBody) {
      const report = {
        clips: { created: 0, updated: 0 },
        metrics: { created: 0, updated: 0 },
        crons: { created: 0, updated: 0 },
        summary: null as "created" | "updated" | null,
        reply: null as { id: number } | null,
        stats: false,
      };

      for (const input of body.clips ?? []) {
        const existing = clips.find((clip) => clip.id === input.id);
        if (existing) {
          const next: Row = { ...existing };
          if (input.platform !== undefined) next.platform = input.platform;
          if (input.url !== undefined) next.url = input.url;
          if (input.thumbnail_url !== undefined) next.thumbnail_url = input.thumbnail_url;
          if (input.hook !== undefined) next.hook = input.hook;
          if (input.caption !== undefined) next.caption = input.caption;
          if (input.posted_at !== undefined) next.posted_at = input.posted_at;
          if (input.views !== undefined) next.views = input.views;
          if (input.likes !== undefined) next.likes = input.likes;
          if (input.comments !== undefined) next.comments = input.comments;
          if (input.format !== undefined) next.format = input.format;
          if (input.duration !== undefined) next.duration = input.duration;
          if (input.music !== undefined) next.music = input.music;
          if (input.views_tt !== undefined) next.tt_views = input.views_tt;
          if (input.views_shorts !== undefined) next.shorts_views = input.views_shorts;
          if (input.views_ig !== undefined) next.ig_views = input.views_ig;
          if (
            input.views_tt !== undefined ||
            input.views_shorts !== undefined ||
            input.views_ig !== undefined
          ) {
            next.views = (next.tt_views ?? 0) + (next.shorts_views ?? 0) + (next.ig_views ?? 0);
          }
          Object.assign(existing, next);
          report.clips.updated += 1;
        } else {
          clips.push(cloneClip(input));
          report.clips.created += 1;
        }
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
        const message = await store.addMessage({
          threadId: body.reply.thread_id ?? "main",
          sender: "assistant",
          text: body.reply.text,
          status: "answered",
        });
        report.reply = { id: message.id };
      }

      if (body.stats) {
        if (body.stats.users !== undefined) stats.users = body.stats.users;
        if (body.stats.servers !== undefined) stats.servers = body.stats.servers;
        stats.updated_at = new Date().toISOString();
        report.stats = true;
      }

      return report;
    },
  };

  return store;
}

export function normalisePlatform(value: string): Platform {
  return isPlatform(value) ? value : "tiktok";
}
