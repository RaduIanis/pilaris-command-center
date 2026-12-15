import { bucharestToday } from "./format";
import { validateFunnelInput } from "./funnel";
import { validateConsoleInput } from "./console";
import { validateDiscordInput } from "./discord";
import {
  isPlatform,
  METRIC_KEYS,
  normalizePlatform,
  type AccountInput,
  type ClipStatInput,
  type IngestBody,
  type MetricKey,
} from "./types";

type ParseResult =
  | { ok: true; body: IngestBody }
  | { ok: false; error: string };

const MAX_THUMB_BYTES = 1_500_000;
const THUMB_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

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

/** Reads a nullable non-negative integer metric. Returns undefined when the key is absent. */
function readMetric(entry: Record<string, unknown>, key: MetricKey): number | null | undefined | string {
  if (entry[key] === undefined) return undefined;
  if (entry[key] === null) return null;
  const number = asNumber(entry[key]);
  if (number === null) return `${key} must be a number or null`;
  return Math.max(0, Math.round(number));
}

function parseStats(value: unknown): ClipStatInput[] | string {
  if (!Array.isArray(value)) return "stats must be an array";
  const out: ClipStatInput[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each stats entry must be an object";
    const platform = normalizePlatform(entry.platform);
    if (!platform) return "stats.platform must be tiktok, shorts or instagram";
    const stat: ClipStatInput = { platform };
    let touched = false;
    for (const key of METRIC_KEYS) {
      const parsed = readMetric(entry, key);
      if (typeof parsed === "string") return `stats ${key}: ${parsed}`;
      if (parsed !== undefined) {
        stat[key] = parsed;
        touched = true;
      }
    }
    if (!touched) return `stats ${platform}: send at least one of ${METRIC_KEYS.join(", ")}`;
    out.push(stat);
  }
  return out;
}

function sniffMime(data: string): string | null {
  if (data.startsWith("/9j/")) return "image/jpeg";
  if (data.startsWith("iVBOR")) return "image/png";
  if (data.startsWith("UklGR")) return "image/webp";
  return null;
}

function parseThumbB64(entry: Record<string, unknown>): { url: string } | { error: string } {
  const raw = entry.thumb_b64;
  if (typeof raw !== "string" || raw.trim().length === 0) return { error: "thumb_b64 must be a non-empty string" };
  let mime = typeof entry.thumb_mime === "string" ? entry.thumb_mime.trim().toLowerCase() : "";
  let data = raw.trim();
  const prefix = /^data:([a-z0-9.+/-]+);base64,(.*)$/i.exec(data);
  if (prefix) {
    mime = (prefix[1] ?? mime).toLowerCase();
    data = prefix[2] ?? "";
  }
  data = data.replace(/\s+/g, "");
  if (!mime) mime = sniffMime(data) ?? "image/jpeg";
  if (!(THUMB_MIMES as readonly string[]).includes(mime)) {
    return { error: "thumb_mime must be image/jpeg, image/png or image/webp" };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { error: "thumb_b64 is not valid base64" };
  const bytes = Math.floor((data.length * 3) / 4);
  if (bytes > MAX_THUMB_BYTES) return { error: "thumb_b64 is larger than 1.5 MB; downscale it or send thumb_url" };
  return { url: `data:${mime};base64,${data}` };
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
      const platform = normalizePlatform(entry.platform);
      if (!platform) return `clip ${id}: platform must be tiktok, shorts or instagram`;
      clip.platform = platform;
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
    if (entry.stats !== undefined) {
      const stats = parseStats(entry.stats);
      if (typeof stats === "string") return `clip ${id}: ${stats}`;
      clip.stats = stats;
    }
    if (entry.thumb_url !== undefined) {
      if (entry.thumb_url === null || entry.thumb_url === "") {
        clip.thumb_url = null;
      } else {
        const url = asString(entry.thumb_url);
        if (!url || !/^https?:\/\//i.test(url)) {
          return `clip ${id}: thumb_url must be an http(s) URL`;
        }
        if (url.length > 2000) return `clip ${id}: thumb_url is too long`;
        clip.thumb_url = url;
      }
    }
    if (entry.thumb_b64 !== undefined) {
      const parsed = parseThumbB64(entry);
      if ("error" in parsed) return `clip ${id}: ${parsed.error}`;
      clip.thumbnail_url = parsed.url;
    } else if (clip.thumb_url !== undefined) {
      clip.thumbnail_url = clip.thumb_url;
    }
    for (const key of ["video_url", "video_embed_url"] as const) {
      if (entry[key] === undefined) continue;
      if (entry[key] === null || entry[key] === "") {
        clip[key] = null;
        continue;
      }
      const url = asString(entry[key]);
      if (!url || !/^https?:\/\//i.test(url)) return `clip ${id}: ${key} must be an http(s) URL`;
      if (url.length > 2000) return `clip ${id}: ${key} is too long`;
      clip[key] = url;
    }
    out.push(clip);
  }
  return out;
}

function parseAccounts(value: unknown): IngestBody["accounts"] | string {
  if (!Array.isArray(value)) return "accounts must be an array";
  const out: AccountInput[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each account must be an object";
    const platform = normalizePlatform(entry.platform);
    if (!platform) return "accounts.platform must be tiktok, shorts or instagram";
    const account: AccountInput = { platform };
    let touched = false;
    for (const key of ["followers", "total_views", "total_likes"] as const) {
      if (entry[key] === undefined) continue;
      if (entry[key] === null) {
        account[key] = null;
        touched = true;
        continue;
      }
      const number = asNumber(entry[key]);
      if (number === null) return `accounts ${platform}: ${key} must be a number or null`;
      account[key] = Math.max(0, Math.round(number));
      touched = true;
    }
    if (!touched) return `accounts ${platform}: send followers, total_views or total_likes`;
    out.push(account);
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

  if (input.accounts !== undefined) {
    const accounts = parseAccounts(input.accounts);
    if (typeof accounts === "string") return { ok: false, error: accounts };
    body.accounts = accounts;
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

  if (input.funnel !== undefined) {
    const funnel = validateFunnelInput(input.funnel, bucharestToday());
    if (!funnel.ok) return { ok: false, error: `funnel: ${funnel.error}` };
    body.funnel = funnel.funnel;
    touched = true;
  }

  if (input.console !== undefined) {
    const consoleResult = validateConsoleInput(input.console);
    if (!consoleResult.ok) return { ok: false, error: `console: ${consoleResult.error}` };
    body.console = consoleResult.console;
    touched = true;
  }

  if (input.discord !== undefined) {
    const discordResult = validateDiscordInput(input.discord, bucharestToday());
    if (!discordResult.ok) return { ok: false, error: `discord: ${discordResult.error}` };
    body.discord = discordResult.discord;
    touched = true;
  }

  if (!touched) {
    return {
      ok: false,
      error:
        "nothing to ingest: send clips, accounts, metrics, crons, summary, reply, stats, funnel, console or discord",
    };
  }

  return { ok: true, body };
}
