import { Pool } from "pg";
import { BACKFILL_SQL, SCHEMA_SQL } from "./schema";
import {
  seedClips,
  seedCrons,
  seedMetrics,
  seedRuns,
  seedStats,
  seedSummaries,
  seedVotes,
} from "./seed";
import { bucharestToday } from "./format";
import type { AccountStatsMap, IngestReport, ReplyResult, Store, TaskResult } from "./store";
import { mergeReview } from "./reviews";
import { cloneDiscordSnapshot, mergeDiscordSnapshot } from "./discord";
import type {
  AccountStats,
  BrandStats,
  ChatMessage,
  ChatStatus,
  Clip,
  ClipReview,
  ClipStatInput,
  ConsoleSnapshot,
  CronJob,
  DiscordDay,
  DiscordRecentEvent,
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

type SqlValue = string | number | null | Date;

const globalPool = globalThis as unknown as { pilarisPool?: Pool };

function pool(): Pool {
  if (!globalPool.pilarisPool) {
    globalPool.pilarisPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      ssl: process.env.PGSSL === "disable" ? undefined : { rejectUnauthorized: false },
    });
  }
  return globalPool.pilarisPool;
}

type DbClip = {
  id: string;
  platform: string;
  url: string | null;
  thumbnail_url: string | null;
  video_url: string | null;
  video_embed_url: string | null;
  hook: string;
  caption: string | null;
  posted_at: Date;
  views: number;
  likes: number;
  comments: number;
  format: string | null;
  duration: number | null;
  music: string | null;
  rating: number | null;
  tt_views: number | null;
  shorts_views: number | null;
  ig_views: number | null;
  wins: string | number;
  losses: string | number;
};

type DbClipStat = {
  clip_id: string;
  platform: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  reach: number | null;
  impressions: number | null;
};

type DbAccount = {
  platform: string;
  followers: number | null;
  total_views: number | null;
  total_likes: number | null;
  updated_at: Date;
};

type DbMetric = { date: string; platform: string; views: number };
type DbCron = {
  id: string;
  name: string;
  cron: string;
  label: string;
  last_run: Date | null;
  next_run: Date | null;
  status: string;
};
type DbChat = {
  id: string | number;
  role: string;
  body: string;
  created_at: Date;
  status: string;
  answered_at: Date | null;
  reply_to: string | number | null;
};
type DbTask = {
  id: string | number;
  body: string;
  status: string;
  result: string | null;
  created_at: Date;
  done_at: Date | null;
};
type DbRun = { id: string; cron_id: string; status: string; output: string; ran_at: Date };
type DbStats = {
  users: number;
  servers: number;
  players: number | null;
  source: string | null;
  updated_at: Date;
};
type DbConsole = {
  users: number | null;
  servers: number | null;
  players: number | null;
  captured_at: Date;
};
type DbDiscord = {
  members: number | null;
  joins_today: number | null;
  leaves_today: number | null;
  net_today: number | null;
  series: string;
  recent_events: string;
  updated_at: Date;
};
type DbFunnel = {
  date: string;
  users_total: number;
  users_with_server: number;
  servers_total: number;
  updated_at: Date;
};

type DbReview = {
  clip_key: string;
  clip_id: string;
  title: string;
  platform: string | null;
  platforms: string;
  posted_at: Date | null;
  hook_score: number | null;
  sound_score: number | null;
  visuals_score: number | null;
  text_score: number | null;
  pacing_score: number | null;
  overall_score: number | null;
  note: string;
  created_at: Date;
  updated_at: Date;
};

const REVIEW_SELECT = `select clip_key, clip_id, title, platform, platforms, posted_at,
  hook_score, sound_score, visuals_score, text_score, pacing_score, overall_score,
  note, created_at, updated_at from clip_reviews`;

function toReview(row: DbReview): ClipReview {
  return {
    clip_key: row.clip_key,
    clip_id: row.clip_id,
    title: row.title,
    platform: row.platform ? asPlatform(row.platform) : null,
    platforms: row.platforms
      ? row.platforms.split(",").flatMap((value) => (isPlatform(value) ? [value] : []))
      : [],
    posted_at: row.posted_at ? row.posted_at.toISOString() : null,
    hook_score: row.hook_score,
    sound_score: row.sound_score,
    visuals_score: row.visuals_score,
    text_score: row.text_score,
    pacing_score: row.pacing_score,
    overall_score: row.overall_score,
    note: row.note,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

const CHAT_SELECT =
  "select id, role, body, created_at, status, answered_at, reply_to from chat_messages";
const TASK_SELECT = "select id, body, status, result, created_at, done_at from tasks";

function asPlatform(value: string): Platform {
  return isPlatform(value) ? value : "tiktok";
}

function toChat(row: DbChat): ChatMessage {
  return {
    id: Number(row.id),
    role: row.role === "owner" ? "owner" : "buffy",
    body: row.body,
    created_at: row.created_at.toISOString(),
    status: (row.status === "answered" ? "answered" : "pending") as ChatStatus,
    answered_at: row.answered_at ? row.answered_at.toISOString() : null,
    reply_to: row.reply_to === null ? null : Number(row.reply_to),
  };
}

function toTask(row: DbTask): Task {
  return {
    id: Number(row.id),
    body: row.body,
    status: row.status === "done" ? "done" : "pending",
    result: row.result,
    created_at: row.created_at.toISOString(),
    done_at: row.done_at ? row.done_at.toISOString() : null,
  };
}

function statsForClip(clipId: string, rows: DbClipStat[]): PlatformStats {
  const stats = emptyStats();
  for (const row of rows) {
    if (row.clip_id !== clipId) continue;
    const platform = asPlatform(row.platform);
    const current = stats[platform];
    for (const key of METRIC_KEYS) current[key] = row[key];
  }
  return stats;
}

function toClip(row: DbClip, stats: PlatformStats): Clip {
  return {
    id: row.id,
    platform: asPlatform(row.platform),
    url: row.url,
    thumbnail_url: row.thumbnail_url,
    video_url: row.video_url,
    video_embed_url: row.video_embed_url,
    hook: row.hook,
    caption: row.caption,
    posted_at: row.posted_at.toISOString(),
    views: row.views,
    likes: row.likes,
    comments: row.comments,
    format: row.format,
    duration: row.duration,
    music: row.music,
    rating: row.rating ?? 0,
    wins: Number(row.wins),
    losses: Number(row.losses),
    stats,
  };
}

function toCronStatus(value: string): CronJob["status"] {
  if (value === "failed" || value === "running" || value === "unknown") return value;
  return "ok";
}

type TableName =
  | "clips"
  | "metrics"
  | "crons"
  | "summaries"
  | "clip_platform_stats"
  | "account_stats"
  | "funnel_snapshots";

async function upsert(
  table: TableName,
  keys: string[],
  data: Record<string, SqlValue>,
): Promise<"created" | "updated"> {
  const cols = Object.keys(data);
  const payloadCols = [...keys, ...cols.filter((col) => !keys.includes(col))];
  const values = payloadCols.map((col) => data[col]);
  const placeholders = payloadCols.map((_, index) => `$${index + 1}`);
  const updateCols = cols.filter((col) => !keys.includes(col));

  const sql =
    updateCols.length === 0
      ? `insert into ${table} (${payloadCols.join(", ")}) values (${placeholders.join(", ")}) on conflict (${keys.join(", ")}) do nothing returning (xmax = 0) as inserted`
      : `insert into ${table} (${payloadCols.join(", ")}) values (${placeholders.join(", ")}) on conflict (${keys.join(", ")}) do update set ${[
          ...updateCols.map((col) => `${col} = excluded.${col}`),
          "updated_at = now()",
        ].join(", ")} returning (xmax = 0) as inserted`;

  const result = await pool().query<{ inserted: boolean }>(sql, values);
  return result.rows[0]?.inserted === true ? "created" : "updated";
}

/** Copies the per-channel view rows into the legacy columns and the clip total. */
async function syncClipTotals(clipId: string): Promise<void> {
  await pool().query(
    `update clips c set
       views = coalesce((select sum(s.views) from clip_platform_stats s where s.clip_id = c.id), 0),
       tt_views = (select s.views from clip_platform_stats s where s.clip_id = c.id and s.platform = 'tiktok'),
       shorts_views = (select s.views from clip_platform_stats s where s.clip_id = c.id and s.platform = 'youtube'),
       ig_views = (select s.views from clip_platform_stats s where s.clip_id = c.id and s.platform = 'instagram'),
       updated_at = now()
     where c.id = $1`,
    [clipId],
  );
}

const CLIP_SELECT = `
  select c.id, c.platform, c.url, c.thumbnail_url, c.video_url, c.video_embed_url, c.hook, c.caption,
         c.posted_at, c.views, c.likes, c.comments, c.format, c.duration, c.music, c.rating,
         c.tt_views, c.shorts_views, c.ig_views,
         (select count(*) from arena_votes v where v.winner_id = c.id) as wins,
         (select count(*) from arena_votes v where v.loser_id = c.id) as losses
  from clips c
`;

const STAT_SELECT = `
  select clip_id, platform, views, likes, comments, shares, saves, reach, impressions
  from clip_platform_stats
`;

export function createPgStore(): Store {
  let initPromise: Promise<void> | null = null;

  async function doInit(): Promise<void> {
    await pool().query(SCHEMA_SQL);
    const client = await pool().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(727272)");
      const count = await client.query<{ count: number }>("select count(*)::int as count from clips");
      if ((count.rows[0]?.count ?? 0) === 0) {
        for (const clip of seedClips()) {
          const tt = clip.views_tt ?? null;
          const shorts = clip.views_shorts ?? null;
          const ig = clip.views_ig ?? null;
          const total = (tt ?? 0) + (shorts ?? 0) + (ig ?? 0);
          await client.query(
            `insert into clips (id, platform, url, thumbnail_url, hook, caption, posted_at, views, likes, comments, format, duration, music, rating, tt_views, shorts_views, ig_views)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
            [
              clip.id,
              clip.platform ?? "tiktok",
              clip.url ?? null,
              clip.thumbnail_url ?? null,
              clip.hook ?? "",
              clip.caption ?? null,
              clip.posted_at ? new Date(clip.posted_at) : new Date(),
              clip.views ?? total,
              clip.likes ?? 0,
              clip.comments ?? 0,
              clip.format ?? null,
              clip.duration ?? null,
              clip.music ?? null,
              clip.rating ?? null,
              tt,
              shorts,
              ig,
            ],
          );
        }
        for (const metric of seedMetrics()) {
          await client.query(
            "insert into metrics (date, platform, views) values ($1, $2, $3)",
            [metric.date, metric.platform, metric.views],
          );
        }
        for (const cron of seedCrons()) {
          await client.query(
            `insert into crons (id, name, cron, label, last_run, next_run, status)
             values ($1, $2, $3, $4, $5, $6, $7)`,
            [
              cron.id,
              cron.name ?? cron.id,
              cron.cron ?? "",
              cron.label ?? "",
              cron.last_run ? new Date(cron.last_run) : null,
              cron.next_run ? new Date(cron.next_run) : null,
              cron.status ?? "ok",
            ],
          );
        }
        for (const summary of seedSummaries()) {
          await client.query("insert into summaries (date, text) values ($1, $2)", [
            summary.date,
            summary.text,
          ]);
        }
        for (const run of seedRuns()) {
          await client.query(
            `insert into job_runs (cron_id, status, output, ran_at) values ($1, $2, $3, $4)`,
            [run.cron_id, run.status, run.output, new Date(run.ran_at)],
          );
        }
        await client.query(
          `insert into brand_stats (id, users, servers) values ('main', $1, $2)`,
          [seedStats().users, seedStats().servers],
        );
        for (const vote of seedVotes()) {
          await client.query("insert into arena_votes (winner_id, loser_id) values ($1, $2)", [
            vote.winnerId,
            vote.loserId,
          ]);
        }
      }
      await client.query(BACKFILL_SQL);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function listStats(clipId?: string): Promise<DbClipStat[]> {
    const result = clipId
      ? await pool().query<DbClipStat>(`${STAT_SELECT} where clip_id = $1`, [clipId])
      : await pool().query<DbClipStat>(STAT_SELECT);
    return result.rows;
  }

  const store: Store = {
    async init() {
      if (!initPromise) initPromise = doInit();
      return initPromise;
    },

    async listClips() {
      const [clips, stats] = await Promise.all([
        pool().query<DbClip>(`${CLIP_SELECT} order by c.posted_at desc`),
        listStats(),
      ]);
      return clips.rows.map((row) => toClip(row, statsForClip(row.id, stats)));
    },

    async getClip(id) {
      const [clips, stats] = await Promise.all([
        pool().query<DbClip>(`${CLIP_SELECT} where c.id = $1`, [id]),
        listStats(id),
      ]);
      const row = clips.rows[0];
      return row ? toClip(row, statsForClip(row.id, stats)) : null;
    },

    async rateClip(id, rating) {
      const value = Math.min(5, Math.max(1, Math.round(rating)));
      const updated = await pool().query("update clips set rating = $2, updated_at = now() where id = $1", [
        id,
        value,
      ]);
      if (updated.rowCount === 0) return null;
      return store.getClip(id);
    },

    async recordVote(winnerId, loserId) {
      if (winnerId === loserId) return false;
      try {
        await pool().query("insert into arena_votes (winner_id, loser_id) values ($1, $2)", [
          winnerId,
          loserId,
        ]);
        return true;
      } catch {
        return false;
      }
    },

    async listMetrics() {
      const result = await pool().query<DbMetric>(
        "select to_char(date, 'YYYY-MM-DD') as date, platform, views from metrics order by date asc",
      );
      return result.rows.map((row) => ({
        date: row.date,
        platform: asPlatform(row.platform),
        views: row.views,
      }));
    },

    async listCrons() {
      const result = await pool().query<DbCron>(
        `select id, name, cron, label, last_run, next_run, status from crons
         order by case when status = 'failed' then 0 when status = 'running' then 1 else 2 end,
                  next_run asc nulls last, name asc`,
      );
      return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        cron: row.cron,
        label: row.label,
        last_run: row.last_run ? row.last_run.toISOString() : null,
        next_run: row.next_run ? row.next_run.toISOString() : null,
        status: toCronStatus(row.status),
      }));
    },

    async listRuns(limit) {
      const result = await pool().query<DbRun>(
        "select id, cron_id, status, output, ran_at from job_runs order by ran_at desc limit $1",
        [Math.min(100, Math.max(1, limit))],
      );
      return result.rows.map(
        (row): JobRun => ({
          id: Number(row.id),
          cron_id: row.cron_id,
          status: row.status,
          output: row.output,
          ran_at: row.ran_at.toISOString(),
        }),
      );
    },

    async listSummaries() {
      const result = await pool().query<{ date: string; text: string }>(
        "select to_char(date, 'YYYY-MM-DD') as date, text from summaries order by date desc",
      );
      return result.rows.map((row): Summary => ({ date: row.date, text: row.text }));
    },

    async getStats() {
      const result = await pool().query<DbStats>(
        "select users, servers, players, source, updated_at from brand_stats where id = 'main'",
      );
      const row = result.rows[0];
      if (!row) {
        return {
          users: null,
          servers: null,
          players: null,
          source: null,
          updated_at: new Date().toISOString(),
        };
      }
      return {
        users: row.users,
        servers: row.servers,
        players: row.players ?? null,
        source: row.source ?? null,
        updated_at: row.updated_at.toISOString(),
      };
    },

    async getConsole(): Promise<ConsoleSnapshot | null> {
      const result = await pool().query<DbConsole>(
        "select users, servers, players, captured_at from console_snapshots order by captured_at desc, id desc limit 1",
      );
      const row = result.rows[0];
      if (!row) return null;
      const captured = row.captured_at.toISOString();
      return {
        users: row.users,
        servers: row.servers,
        players: row.players,
        captured_at: captured,
        updated_at: captured,
      };
    },

    async listConsoleHistory(): Promise<ConsoleSnapshot[]> {
      // Latest snapshot per hour, oldest first (last 168 hours).
      const result = await pool().query<DbConsole>(
        `select users, servers, players, captured_at from (
           select users, servers, players, captured_at,
                  row_number() over (partition by date_trunc('hour', captured_at) order by captured_at desc, id desc) as rn
           from console_snapshots
         ) hourly where rn = 1 order by captured_at asc`,
      );
      return result.rows.slice(-168).map((row) => {
        const captured = row.captured_at.toISOString();
        return {
          users: row.users,
          servers: row.servers,
          players: row.players,
          captured_at: captured,
          updated_at: captured,
        };
      });
    },

    async getDiscord(): Promise<DiscordSnapshot | null> {
      const result = await pool().query<DbDiscord>(
        "select members, joins_today, leaves_today, net_today, series, recent_events, updated_at from discord_stats where id = 'main'",
      );
      const row = result.rows[0];
      if (!row) return null;
      let days: DiscordDay[] = [];
      let recent: DiscordRecentEvent[] = [];
      try {
        const parsed = JSON.parse(row.series) as unknown;
        if (Array.isArray(parsed)) {
          days = parsed.flatMap((day) =>
            day && typeof day === "object" && "date" in day && "joins" in day && "leaves" in day
              ? [
                  {
                    date: String((day as DiscordDay).date),
                    joins: Number((day as DiscordDay).joins) || 0,
                    leaves: Number((day as DiscordDay).leaves) || 0,
                  },
                ]
              : [],
          );
        }
      } catch {
        days = [];
      }
      try {
        const parsed = JSON.parse(row.recent_events) as unknown;
        if (Array.isArray(parsed)) {
          recent = parsed.flatMap((event) => {
            if (!event || typeof event !== "object") return [];
            const e = event as DiscordRecentEvent;
            return e.username && (e.event === "join" || e.event === "leave") && e.at
              ? [{ username: String(e.username), event: e.event, at: String(e.at) }]
              : [];
          });
        }
      } catch {
        recent = [];
      }
      const snapshot: DiscordSnapshot = {
        members: row.members,
        joins_today: row.joins_today,
        leaves_today: row.leaves_today,
        net_today: row.net_today,
        days,
        recent_events: recent,
        updated_at: row.updated_at.toISOString(),
      };
      return cloneDiscordSnapshot(snapshot);
    },

    async getAccountStats(): Promise<AccountStatsMap> {
      const result = await pool().query<DbAccount>(
        "select platform, followers, total_views, total_likes, updated_at from account_stats",
      );
      const map: AccountStatsMap = { tiktok: null, youtube: null, instagram: null };
      for (const row of result.rows) {
        const platform = asPlatform(row.platform);
        const account: AccountStats = {
          platform,
          followers: row.followers,
          total_views: row.total_views,
          total_likes: row.total_likes,
          updated_at: row.updated_at.toISOString(),
        };
        map[platform] = account;
      }
      return map;
    },

    async listFunnel(): Promise<FunnelSnapshot[]> {
      const result = await pool().query<DbFunnel>(
        "select to_char(date, 'YYYY-MM-DD') as date, users_total, users_with_server, servers_total, updated_at from funnel_snapshots order by date asc",
      );
      return result.rows.map(
        (row): FunnelSnapshot => ({
          date: row.date,
          users_total: row.users_total,
          users_with_server: row.users_with_server,
          servers_total: row.servers_total,
          updated_at: row.updated_at.toISOString(),
        }),
      );
    },

    async listChat(afterId) {
      const result = await pool().query<DbChat>(
        `${CHAT_SELECT} where id > $1 order by id asc limit 500`,
        [Math.max(0, afterId)],
      );
      return result.rows.map(toChat);
    },

    async addOwnerMessage(body) {
      const result = await pool().query<DbChat>(
        `insert into chat_messages (role, body, status) values ('owner', $1, 'pending')
         returning id, role, body, created_at, status, answered_at, reply_to`,
        [body],
      );
      const row = result.rows[0];
      if (!row) throw new Error("chat insert returned no row");
      return toChat(row);
    },

    async addBuffyMessage(body) {
      const pending = await pool().query<{ id: string | number }>(
        "select id from chat_messages where role = 'owner' and status = 'pending' order by id asc limit 1",
      );
      const target = pending.rows[0];
      if (target) {
        const answered = await store.replyToChat(Number(target.id), body);
        if (answered.ok && answered.reply) return answered.reply;
      }
      const result = await pool().query<DbChat>(
        `insert into chat_messages (role, body, status, answered_at) values ('buffy', $1, 'answered', now())
         returning id, role, body, created_at, status, answered_at, reply_to`,
        [body],
      );
      const row = result.rows[0];
      if (!row) throw new Error("chat insert returned no row");
      return toChat(row);
    },

    async replyToChat(messageId, body): Promise<ReplyResult> {
      const client = await pool().connect();
      try {
        await client.query("begin");
        const found = await client.query<{ id: string; role: string; status: string }>(
          "select id, role, status from chat_messages where id = $1 for update",
          [messageId],
        );
        const target = found.rows[0];
        if (!target || target.role !== "owner") {
          await client.query("rollback");
          return { ok: false, reason: "not_found" };
        }
        if (target.status === "answered") {
          const existing = await client.query<DbChat>(
            `${CHAT_SELECT} where reply_to = $1 order by id asc limit 1`,
            [messageId],
          );
          await client.query("commit");
          const row = existing.rows[0];
          return { ok: true, reply: row ? toChat(row) : null, already: true };
        }
        const inserted = await client.query<DbChat>(
          `insert into chat_messages (role, body, status, answered_at, reply_to)
           values ('buffy', $1, 'answered', now(), $2)
           returning id, role, body, created_at, status, answered_at, reply_to`,
          [body, messageId],
        );
        await client.query(
          "update chat_messages set status = 'answered', answered_at = now() where id = $1",
          [messageId],
        );
        await client.query("commit");
        const row = inserted.rows[0];
        if (!row) throw new Error("chat reply returned no row");
        return { ok: true, reply: toChat(row), already: false };
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async listPendingChat() {
      const result = await pool().query<DbChat>(
        `${CHAT_SELECT} where role = 'owner' and status = 'pending' order by id asc limit 200`,
      );
      return result.rows.map(toChat);
    },

    async listTasks(limit) {
      const result = await pool().query<DbTask>(
        `${TASK_SELECT} order by id desc limit $1`,
        [Math.min(100, Math.max(1, limit))],
      );
      return result.rows.map(toTask);
    },

    async addTask(body) {
      const result = await pool().query<DbTask>(
        `insert into tasks (body, status) values ($1, 'pending')
         returning id, body, status, result, created_at, done_at`,
        [body],
      );
      const row = result.rows[0];
      if (!row) throw new Error("task insert returned no row");
      return toTask(row);
    },

    async listPendingTasks() {
      const result = await pool().query<DbTask>(
        `${TASK_SELECT} where status = 'pending' order by id asc limit 200`,
      );
      return result.rows.map(toTask);
    },

    async completeTask(id, result): Promise<TaskResult> {
      const existing = await pool().query<DbTask>(`${TASK_SELECT} where id = $1`, [id]);
      const row = existing.rows[0];
      if (!row) return { ok: false, reason: "not_found" };
      if (row.status === "done") return { ok: true, task: toTask(row), already: true };
      const updated = await pool().query<DbTask>(
        `update tasks set status = 'done', result = $2, done_at = now()
         where id = $1 and status = 'pending'
         returning id, body, status, result, created_at, done_at`,
        [id, result],
      );
      const next = updated.rows[0];
      if (!next) {
        // Another call finished it between the read and the update.
        const again = await pool().query<DbTask>(`${TASK_SELECT} where id = $1`, [id]);
        const finalRow = again.rows[0];
        if (!finalRow) return { ok: false, reason: "not_found" };
        return { ok: true, task: toTask(finalRow), already: true };
      }
      return { ok: true, task: toTask(next), already: false };
    },

    async getReview(clipKey) {
      const result = await pool().query<DbReview>(`${REVIEW_SELECT} where clip_key = $1`, [clipKey]);
      const row = result.rows[0];
      return row ? toReview(row) : null;
    },

    async listReviews(limit) {
      const result = await pool().query<DbReview>(
        `${REVIEW_SELECT} order by updated_at desc limit $1`,
        [Math.min(500, Math.max(1, Math.floor(limit) || 200))],
      );
      return result.rows.map(toReview);
    },

    async upsertReview(input) {
      const existing = await store.getReview(input.clip_key);
      const now = new Date();
      const merged = mergeReview(existing, input, now.toISOString());
      const result = await pool().query<DbReview>(
        `insert into clip_reviews (
           clip_key, clip_id, title, platform, platforms, posted_at,
           hook_score, sound_score, visuals_score, text_score, pacing_score,
           overall_score, note, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         on conflict (clip_key) do update set
           clip_id = excluded.clip_id,
           title = excluded.title,
           platform = excluded.platform,
           platforms = excluded.platforms,
           posted_at = excluded.posted_at,
           hook_score = excluded.hook_score,
           sound_score = excluded.sound_score,
           visuals_score = excluded.visuals_score,
           text_score = excluded.text_score,
           pacing_score = excluded.pacing_score,
           overall_score = excluded.overall_score,
           note = excluded.note,
           updated_at = now()
         returning clip_key, clip_id, title, platform, platforms, posted_at,
           hook_score, sound_score, visuals_score, text_score, pacing_score,
           overall_score, note, created_at, updated_at`,
        [
          merged.clip_key,
          merged.clip_id,
          merged.title,
          merged.platform,
          merged.platforms.join(","),
          merged.posted_at ? new Date(merged.posted_at) : null,
          merged.hook_score,
          merged.sound_score,
          merged.visuals_score,
          merged.text_score,
          merged.pacing_score,
          merged.overall_score,
          merged.note,
          new Date(merged.created_at),
          now,
        ],
      );
      const row = result.rows[0];
      return row ? toReview(row) : merged;
    },

    async ingest(body: IngestBody): Promise<IngestReport> {
      const report: IngestReport = {
        clips: { created: 0, updated: 0 },
        clip_stats: 0,
        accounts: { created: 0, updated: 0 },
        metrics: { created: 0, updated: 0 },
        crons: { created: 0, updated: 0 },
        summary: null,
        reply: null,
        stats: false,
        funnel: null,
        console: false,
        discord: false,
      };

      for (const clip of body.clips ?? []) {
        const data: Record<string, SqlValue> = { id: clip.id };
        if (clip.platform !== undefined) data.platform = clip.platform;
        if (clip.url !== undefined) data.url = clip.url;
        if (clip.thumbnail_url !== undefined) data.thumbnail_url = clip.thumbnail_url;
        if (clip.video_url !== undefined) data.video_url = clip.video_url;
        if (clip.video_embed_url !== undefined) data.video_embed_url = clip.video_embed_url;
        if (clip.hook !== undefined) data.hook = clip.hook;
        if (clip.caption !== undefined) data.caption = clip.caption;
        if (clip.posted_at !== undefined) data.posted_at = new Date(clip.posted_at);
        if (clip.views !== undefined) data.views = clip.views;
        if (clip.likes !== undefined) data.likes = clip.likes;
        if (clip.comments !== undefined) data.comments = clip.comments;
        if (clip.format !== undefined) data.format = clip.format;
        if (clip.duration !== undefined) data.duration = clip.duration;
        if (clip.music !== undefined) data.music = clip.music;

        const legacy: Array<[Platform, number | null | undefined]> = [
          ["tiktok", clip.views_tt],
          ["youtube", clip.views_shorts],
          ["instagram", clip.views_ig],
        ];
        const statInputs: ClipStatInput[] = [
          ...(clip.stats ?? []),
          ...legacy.flatMap(([platform, views]) =>
            views === undefined ? [] : [{ platform, views }],
          ),
        ];

        if (Object.keys(data).length > 1) {
          const change = await upsert("clips", ["id"], data);
          report.clips[change] += 1;
        }

        for (const stat of statInputs) {
          const row: Record<string, SqlValue> = { clip_id: clip.id, platform: stat.platform };
          for (const key of METRIC_KEYS) {
            if (stat[key] !== undefined) row[key] = stat[key] ?? null;
          }
          await upsert("clip_platform_stats", ["clip_id", "platform"], row);
          report.clip_stats += 1;
        }

        if (statInputs.length > 0) {
          await syncClipTotals(clip.id);
        } else if (clip.views !== undefined && Object.keys(data).length === 1) {
          await upsert("clips", ["id"], data);
          report.clips.updated += 1;
        }
      }

      for (const account of body.accounts ?? []) {
        const row: Record<string, SqlValue> = { platform: account.platform };
        if (account.followers !== undefined) row.followers = account.followers;
        if (account.total_views !== undefined) row.total_views = account.total_views;
        if (account.total_likes !== undefined) row.total_likes = account.total_likes;
        const change = await upsert("account_stats", ["platform"], row);
        report.accounts[change] += 1;
      }

      for (const metric of body.metrics ?? []) {
        const change = await upsert("metrics", ["date", "platform"], {
          date: metric.date,
          platform: metric.platform,
          views: metric.views,
        });
        report.metrics[change] += 1;
      }

      for (const cron of body.crons ?? []) {
        const data: Record<string, SqlValue> = { id: cron.id };
        if (cron.name !== undefined) data.name = cron.name;
        if (cron.cron !== undefined) data.cron = cron.cron;
        if (cron.label !== undefined) data.label = cron.label;
        if (cron.last_run !== undefined) data.last_run = cron.last_run ? new Date(cron.last_run) : null;
        if (cron.next_run !== undefined) data.next_run = cron.next_run ? new Date(cron.next_run) : null;
        if (cron.status !== undefined) data.status = cron.status;
        const change = await upsert("crons", ["id"], data);
        report.crons[change] += 1;
      }

      if (body.summary) {
        const date = body.summary.date ?? new Date().toISOString().slice(0, 10);
        report.summary = await upsert("summaries", ["date"], { date, text: body.summary.text });
      }

      if (body.reply) {
        const message = await store.addBuffyMessage(body.reply.text);
        report.reply = { id: message.id };
      }

      if (body.stats) {
        const users = body.stats.users ?? 0;
        const servers = body.stats.servers ?? 0;
        await pool().query(
          `insert into brand_stats (id, users, servers) values ('main', $1, $2)
           on conflict (id) do update set
             users = case when $3 then excluded.users else brand_stats.users end,
             servers = case when $4 then excluded.servers else brand_stats.servers end,
             updated_at = now()`,
          [users, servers, body.stats.users !== undefined, body.stats.servers !== undefined],
        );
        report.stats = true;
      }

      if (body.console) {
        const capturedAt = body.console.captured_at ? new Date(body.console.captured_at) : new Date();
        await pool().query(
          "insert into console_snapshots (users, servers, players, captured_at) values ($1, $2, $3, $4)",
          [
            body.console.users ?? null,
            body.console.servers ?? null,
            body.console.players ?? null,
            capturedAt,
          ],
        );
        await pool().query(
          `insert into brand_stats (id, users, servers, players, source, updated_at)
           values ('main', coalesce($1, 0), coalesce($2, 0), $3, 'console', $4)
           on conflict (id) do update set
             users = case when $5 then excluded.users else brand_stats.users end,
             servers = case when $6 then excluded.servers else brand_stats.servers end,
             players = case when $7 then excluded.players else brand_stats.players end,
             source = 'console',
             updated_at = $4`,
          [
            body.console.users ?? null,
            body.console.servers ?? null,
            body.console.players ?? null,
            capturedAt,
            body.console.users !== undefined,
            body.console.servers !== undefined,
            body.console.players !== undefined,
          ],
        );
        report.console = true;
      }

      if (body.discord) {
        const previous = await store.getDiscord();
        const merged = mergeDiscordSnapshot(previous, body.discord, new Date().toISOString());
        await pool().query(
          `insert into discord_stats (id, members, joins_today, leaves_today, net_today, series, recent_events, updated_at)
           values ('main', $1, $2, $3, $4, $5, $6, now())
           on conflict (id) do update set
             members = excluded.members,
             joins_today = excluded.joins_today,
             leaves_today = excluded.leaves_today,
             net_today = excluded.net_today,
             series = excluded.series,
             recent_events = excluded.recent_events,
             updated_at = now()`,
          [
            merged.members,
            merged.joins_today,
            merged.leaves_today,
            merged.net_today,
            JSON.stringify(merged.days),
            JSON.stringify(merged.recent_events),
          ],
        );
        for (const day of merged.days) {
          await pool().query(
            `insert into discord_daily (date, joins, leaves) values ($1, $2, $3)
             on conflict (date) do update set joins = excluded.joins, leaves = excluded.leaves, updated_at = now()`,
            [day.date, day.joins, day.leaves],
          );
        }
        report.discord = true;
      }

      if (body.funnel) {
        report.funnel = await upsert("funnel_snapshots", ["date"], {
          date: body.funnel.date ?? bucharestToday(),
          users_total: body.funnel.users_total,
          users_with_server: body.funnel.users_with_server,
          servers_total: body.funnel.servers_total,
        });
      }

      return report;
    },
  };

  return store;
}
