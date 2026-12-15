import type {
  AccountStats,
  BrandStats,
  ChatMessage,
  Clip,
  ClipReview,
  ClipReviewInput,
  ConsoleSnapshot,
  CronJob,
  DiscordSnapshot,
  FunnelSnapshot,
  IngestBody,
  JobRun,
  Metric,
  Platform,
  Summary,
  Task,
} from "./types";

export type ChangeCount = { created: number; updated: number };

export type IngestReport = {
  clips: ChangeCount;
  clip_stats: number;
  accounts: ChangeCount;
  metrics: ChangeCount;
  crons: ChangeCount;
  summary: "created" | "updated" | null;
  reply: { id: number } | null;
  stats: boolean;
  funnel: "created" | "updated" | null;
  console: boolean;
  discord: boolean;
};

export type AccountStatsMap = Record<Platform, AccountStats | null>;

export type ReplyResult =
  | { ok: true; reply: ChatMessage | null; already: boolean }
  | { ok: false; reason: "not_found" };

export type TaskResult =
  | { ok: true; task: Task; already: boolean }
  | { ok: false; reason: "not_found" };

export interface Store {
  init(): Promise<void>;
  listClips(): Promise<Clip[]>;
  getClip(id: string): Promise<Clip | null>;
  rateClip(id: string, rating: number): Promise<Clip | null>;
  recordVote(winnerId: string, loserId: string): Promise<boolean>;
  listMetrics(): Promise<Metric[]>;
  listCrons(): Promise<CronJob[]>;
  listRuns(limit: number): Promise<JobRun[]>;
  listSummaries(): Promise<Summary[]>;
  getStats(): Promise<BrandStats>;
  getAccountStats(): Promise<AccountStatsMap>;
  /** All funnel snapshots, oldest first. */
  listFunnel(): Promise<FunnelSnapshot[]>;
  /** Latest live console snapshot, or null when no VPS push has landed yet. */
  getConsole(): Promise<ConsoleSnapshot | null>;
  /** Hourly console history (latest snapshot per hour), oldest first. */
  listConsoleHistory(): Promise<ConsoleSnapshot[]>;
  /** Latest Discord snapshot, or null when no VPS push has landed yet. */
  getDiscord(): Promise<DiscordSnapshot | null>;
  /** All chat messages newer than afterId, oldest first. */
  listChat(afterId: number): Promise<ChatMessage[]>;
  /** Owner message with status pending. */
  addOwnerMessage(body: string): Promise<ChatMessage>;
  /** Buffy reply that is not tied to a specific owner message (ingest `reply`). Attaches to the oldest pending owner message when there is one. */
  addBuffyMessage(body: string): Promise<ChatMessage>;
  /** Answers one owner message. Idempotent: a second call returns the first reply and creates nothing. */
  replyToChat(messageId: number, body: string): Promise<ReplyResult>;
  /** Owner messages that still wait for an answer, oldest first. */
  listPendingChat(): Promise<ChatMessage[]>;
  listTasks(limit: number): Promise<Task[]>;
  addTask(body: string): Promise<Task>;
  listPendingTasks(): Promise<Task[]>;
  /** Marks a task done. Idempotent: the first result is kept. */
  completeTask(id: number, result: string | null): Promise<TaskResult>;
  /** The owner's review for one clip key, or null when never reviewed. */
  getReview(clipKey: string): Promise<ClipReview | null>;
  /** Latest reviews first (newest updated_at first). */
  listReviews(limit: number): Promise<ClipReview[]>;
  /** Creates or edits the one review for a clip. Absent fields are kept. */
  upsertReview(input: ClipReviewInput): Promise<ClipReview>;
  ingest(body: IngestBody): Promise<IngestReport>;
}

const globalCache = globalThis as unknown as {
  pilarisStore?: Store;
  pilarisStoreMode?: "postgres" | "memory";
};

export function storeMode(): "postgres" | "memory" {
  return globalCache.pilarisStoreMode ?? (process.env.DATABASE_URL ? "postgres" : "memory");
}

export async function getStore(): Promise<Store> {
  if (globalCache.pilarisStore) return globalCache.pilarisStore;

  if (process.env.DATABASE_URL) {
    try {
      const { createPgStore } = await import("./store-pg");
      const store = createPgStore();
      await store.init();
      globalCache.pilarisStore = store;
      globalCache.pilarisStoreMode = "postgres";
      return store;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown error";
      console.warn(`Postgres unavailable, using memory store: ${reason}`);
    }
  }

  const { createMemoryStore } = await import("./store-memory");
  const store = createMemoryStore();
  await store.init();
  globalCache.pilarisStore = store;
  globalCache.pilarisStoreMode = "memory";
  return store;
}
