import type {
  AccountStats,
  BrandStats,
  ChatMessage,
  Clip,
  CronJob,
  IngestBody,
  JobRun,
  Metric,
  Platform,
  Summary,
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
};

export type NewMessage = {
  threadId: string;
  sender: "owner" | "assistant";
  text: string;
  status?: string;
};

export type AccountStatsMap = Record<Platform, AccountStats | null>;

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
  listMessages(afterId: number): Promise<ChatMessage[]>;
  addMessage(input: NewMessage): Promise<ChatMessage>;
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
