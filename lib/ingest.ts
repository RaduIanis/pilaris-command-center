import { isPlatform, type IngestBody } from "./types";

type ParseResult =
  | { ok: true; body: IngestBody }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asIso(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return asString(value) ?? undefined;
}

function parseClips(value: unknown): IngestBody["clips"] | string {
  if (!Array.isArray(value)) return "clips must be an array";
  const out: NonNullable<IngestBody["clips"]> = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each clip must be an object";
    const id = asString(entry.id);
    if (!id) return "each clip needs a string id";
    const clip: NonNullable<IngestBody["clips"]>[number] = { id };
    if (entry.platform !== undefined) {
      if (!isPlatform(entry.platform)) return `clip ${id}: platform must be tiktok, youtube or instagram`;
      clip.platform = entry.platform;
    }
    if (entry.url !== undefined) clip.url = asNullableString(entry.url);
    if (entry.thumbnail_url !== undefined) clip.thumbnail_url = asNullableString(entry.thumbnail_url);
    if (entry.caption !== undefined) clip.caption = asNullableString(entry.caption);
    if (entry.format !== undefined) clip.format = asNullableString(entry.format);
    if (entry.music !== undefined) clip.music = asNullableString(entry.music);
    const hook = asString(entry.hook);
    if (hook) clip.hook = hook;
    const postedAt = asIso(entry.posted_at);
    if (postedAt) clip.posted_at = postedAt;
    for (const key of ["views", "likes", "comments", "duration"] as const) {
      const number = asNumber(entry[key]);
      if (number !== null) clip[key] = Math.max(0, Math.round(number));
    }
    for (const key of ["views_tt", "views_shorts", "views_ig"] as const) {
      if (entry[key] === undefined) continue;
      if (entry[key] === null) {
        clip[key] = null;
        continue;
      }
      const number = asNumber(entry[key]);
      if (number === null) return `clip ${id}: ${key} must be a number or null`;
      clip[key] = Math.max(0, Math.round(number));
    }
    out.push(clip);
  }
  return out;
}

function parseMetrics(value: unknown): IngestBody["metrics"] | string {
  if (!Array.isArray(value)) return "metrics must be an array";
  const out: NonNullable<IngestBody["metrics"]> = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each metric must be an object";
    const date = asString(entry.date);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "each metric needs a date in YYYY-MM-DD form";
    if (!isPlatform(entry.platform)) return `metric ${date}: platform must be tiktok, youtube or instagram`;
    const views = asNumber(entry.views);
    if (views === null) return `metric ${date}/${entry.platform}: views must be a number`;
    out.push({ date, platform: entry.platform, views: Math.max(0, Math.round(views)) });
  }
  return out;
}

function parseCrons(value: unknown): IngestBody["crons"] | string {
  if (!Array.isArray(value)) return "crons must be an array";
  const out: NonNullable<IngestBody["crons"]> = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each cron must be an object";
    const id = asString(entry.id);
    if (!id) return "each cron needs a string id";
    const cron: NonNullable<IngestBody["crons"]>[number] = { id };
    const name = asString(entry.name);
    if (name) cron.name = name;
    const expression = asString(entry.cron);
    if (expression) cron.cron = expression;
    const label = asString(entry.label);
    if (label) cron.label = label;
    if (entry.last_run !== undefined) cron.last_run = entry.last_run === null ? null : asIso(entry.last_run);
    if (entry.next_run !== undefined) cron.next_run = entry.next_run === null ? null : asIso(entry.next_run);
    if (entry.status !== undefined) {
      if (
        entry.status !== "ok" &&
        entry.status !== "failed" &&
        entry.status !== "running" &&
        entry.status !== "unknown"
      ) {
        return `cron ${id}: status must be ok, failed, running or unknown`;
      }
      cron.status = entry.status;
    }
    out.push(cron);
  }
  return out;
}

export function parseIngestBody(input: unknown): ParseResult {
  if (!isRecord(input)) return { ok: false, error: "body must be a JSON object" };
  const body: IngestBody = {};
  let touched = false;

  if (input.clips !== undefined) {
    const clips = parseClips(input.clips);
    if (typeof clips === "string") return { ok: false, error: clips };
    body.clips = clips;
    touched = true;
  }

  if (input.metrics !== undefined) {
    const metrics = parseMetrics(input.metrics);
    if (typeof metrics === "string") return { ok: false, error: metrics };
    body.metrics = metrics;
    touched = true;
  }

  if (input.crons !== undefined) {
    const crons = parseCrons(input.crons);
    if (typeof crons === "string") return { ok: false, error: crons };
    body.crons = crons;
    touched = true;
  }

  if (input.summary !== undefined) {
    if (!isRecord(input.summary)) return { ok: false, error: "summary must be an object" };
    const text = asString(input.summary.text);
    if (!text) return { ok: false, error: "summary.text is required" };
    const date = asString(input.summary.date);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { ok: false, error: "summary.date must be YYYY-MM-DD" };
    }
    body.summary = date ? { date, text } : { text };
    touched = true;
  }

  if (input.reply !== undefined) {
    if (!isRecord(input.reply)) return { ok: false, error: "reply must be an object" };
    const text = asString(input.reply.text);
    if (!text) return { ok: false, error: "reply.text is required" };
    const threadId = asString(input.reply.thread_id) ?? "main";
    body.reply = { thread_id: threadId, text };
    touched = true;
  }

  if (input.stats !== undefined) {
    if (!isRecord(input.stats)) return { ok: false, error: "stats must be an object" };
    const users = asNumber(input.stats.users);
    const servers = asNumber(input.stats.servers);
    if (users === null && servers === null) {
      return { ok: false, error: "stats needs users or servers" };
    }
    body.stats = {
      users: users === null ? undefined : Math.max(0, Math.round(users)),
      servers: servers === null ? undefined : Math.max(0, Math.round(servers)),
    };
    touched = true;
  }

  if (!touched) {
    return {
      ok: false,
      error: "nothing to ingest: send clips, metrics, crons, summary, reply or stats",
    };
  }

  return { ok: true, body };
}
