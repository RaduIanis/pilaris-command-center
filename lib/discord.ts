import { bucharestToday } from "./format";
import { addDays, bucketLabel, bucketLabelLong } from "./periods";
import type {
  DiscordDay,
  DiscordEventKind,
  DiscordInput,
  DiscordRecentEvent,
  DiscordSnapshot,
} from "./types";

/**
 * Discord joins/leaves tracking pushed from the VPS bot database.
 * Pure validation and aggregation helpers behind the DISCORD card.
 * Missing numbers stay null ("no data") — never a fake 0.
 */

export const DISCORD_WINDOW_DAYS = 14;

type ValidationResult =
  | { ok: true; discord: DiscordInput }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Optional non-negative integer. Undefined = absent, null = explicit null. */
function readCount(entry: Record<string, unknown>, key: string): number | null | undefined | string {
  const raw = entry[key];
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const value = typeof raw === "string" ? Number(raw.trim()) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return `${key} must be a number or null`;
  if (value < 0) return `${key} must not be negative`;
  return Math.round(value);
}

/** Signed integer (net today may be negative). */
function readSigned(entry: Record<string, unknown>, key: string): number | undefined | string {
  const raw = entry[key];
  if (raw === undefined || raw === null) return undefined;
  const value = typeof raw === "string" ? Number(raw.trim()) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return `${key} must be a number`;
  return Math.round(value);
}

function isRealCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseDays(value: unknown): DiscordDay[] | string {
  if (!Array.isArray(value)) return "discord.days must be an array";
  const out: DiscordDay[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each discord day must be an object";
    const date = typeof entry.date === "string" ? entry.date.trim() : "";
    if (!isRealCalendarDate(date)) return "discord day date must be a real YYYY-MM-DD date";
    const joins = readCount(entry, "joins");
    if (typeof joins === "string") return joins;
    const leaves = readCount(entry, "leaves");
    if (typeof leaves === "string") return leaves;
    if (joins === undefined && leaves === undefined) {
      return `discord day ${date}: send joins or leaves`;
    }
    out.push({ date, joins: joins ?? 0, leaves: leaves ?? 0 });
  }
  return out;
}

function parseRecentEvents(value: unknown): DiscordRecentEvent[] | string {
  if (!Array.isArray(value)) return "discord.recent_events must be an array";
  const out: DiscordRecentEvent[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return "each discord recent event must be an object";
    const usernameRaw = entry.username !== undefined ? entry.username : entry.user;
    const username =
      typeof usernameRaw === "string" && usernameRaw.trim().length > 0 ? usernameRaw.trim().slice(0, 100) : null;
    if (!username) return "discord recent event needs a username";
    const kindRaw = entry.event !== undefined ? entry.event : entry.type;
    const kind = typeof kindRaw === "string" ? kindRaw.trim().toLowerCase() : "";
    if (kind !== "join" && kind !== "leave") {
      return "discord recent event event must be join or leave";
    }
    const atRaw = entry.at !== undefined ? entry.at : entry.created_at !== undefined ? entry.created_at : entry.time;
    if (typeof atRaw !== "string" || atRaw.trim() === "") {
      return "discord recent event needs an at timestamp";
    }
    const parsed = new Date(atRaw.trim());
    // Bot timestamps arrive as "YYYY-MM-DD HH:MM:SS" (UTC, SQLite CURRENT_TIMESTAMP).
    const at = Number.isNaN(parsed.getTime())
      ? `${atRaw.trim().replace(" ", "T")}Z`
      : parsed.toISOString();
    if (Number.isNaN(new Date(at).getTime())) return "discord recent event at must be a timestamp";
    out.push({ username, event: kind as DiscordEventKind, at });
  }
  return out;
}

/**
 * Exactly `days` day slots ending with `today` (YYYY-MM-DD), oldest first.
 * Input days are matched by date (last one wins), unknown days are real
 * zeros from the bot query, days outside the window are dropped.
 */
export function discordSeries(
  input: DiscordDay[] | null | undefined,
  today: string,
  days = DISCORD_WINDOW_DAYS,
): DiscordDay[] {
  const count = Math.min(90, Math.max(1, Math.floor(days) || DISCORD_WINDOW_DAYS));
  const byDate = new Map<string, DiscordDay>();
  for (const day of input ?? []) {
    if (!isRealCalendarDate(day.date)) continue;
    byDate.set(day.date, {
      date: day.date,
      joins: Math.max(0, Math.round(day.joins) || 0),
      leaves: Math.max(0, Math.round(day.leaves) || 0),
    });
  }
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) keys.push(addDays(today, -i));
  return keys.map((date) => byDate.get(date) ?? { date, joins: 0, leaves: 0 });
}

/** Net change for one day / today: joins - leaves. */
export function discordNet(joins: number, leaves: number): number {
  return (Number.isFinite(joins) ? joins : 0) - (Number.isFinite(leaves) ? leaves : 0);
}

/** +3 / -1 / 0 label for a net count. */
export function formatDiscordNet(net: number | null | undefined): string {
  if (net === null || net === undefined || !Number.isFinite(net)) return "—";
  if (net > 0) return `+${Math.round(net)}`;
  return `${Math.round(net)}`;
}

/**
 * Normalizes recent events: parseable newest first, capped at `limit`
 * (default 10). Events with an invalid time keep their input order after
 * the dated ones (stable), so a push never scrambles the bot order.
 */
export function normalizeRecentEvents(
  events: DiscordRecentEvent[] | null | undefined,
  limit = 10,
): DiscordRecentEvent[] {
  const cap = Math.min(100, Math.max(0, Math.floor(limit) || 0));
  const list = [...(events ?? [])];
  const time = (event: DiscordRecentEvent) => new Date(event.at).getTime();
  list.sort((a, b) => {
    const ta = time(a);
    const tb = time(b);
    const aValid = !Number.isNaN(ta);
    const bValid = !Number.isNaN(tb);
    if (aValid && bValid) return tb - ta;
    if (aValid) return -1;
    if (bValid) return 1;
    return 0;
  });
  return list.slice(0, cap);
}

export type DiscordChartPoint = DiscordDay & {
  label: string;
  labelLong: string;
  net: number;
};

/** Chart-ready points for the DISCORD card (labels + per-day net). */
export function discordChartPoints(
  days: DiscordDay[],
): DiscordChartPoint[] {
  return days.map((day) => ({
    ...day,
    label: bucketLabel(day.date, "day"),
    labelLong: bucketLabelLong(day.date, "day"),
    net: discordNet(day.joins, day.leaves),
  }));
}

/** Window totals over a series. */
export function discordWindowTotals(days: DiscordDay[]): { joins: number; leaves: number; net: number } {
  let joins = 0;
  let leaves = 0;
  for (const day of days) {
    joins += Math.max(0, day.joins || 0);
    leaves += Math.max(0, day.leaves || 0);
  }
  return { joins, leaves, net: joins - leaves };
}

/**
 * Validates one `discord` ingest payload against `today` (YYYY-MM-DD,
 * Bucharest). Days are normalized to the last 14 days ending today;
 * recent events are normalized newest-first, max 10. When joins_today
 * and leaves_today are both present, net_today is derived from them.
 * Accepts `members`/`member_count` and `days`/`series` aliases.
 */
export function validateDiscordInput(input: unknown, today: string): ValidationResult {
  if (!isRecord(input)) return { ok: false, error: "discord must be an object" };
  if (!isRealCalendarDate(today)) return { ok: false, error: "discord today must be YYYY-MM-DD" };

  const out: DiscordInput = {};
  let touched = false;

  const membersRaw = input.members !== undefined ? input.members : input.member_count;
  if (membersRaw !== undefined) {
    const members = readCount({ members: membersRaw }, "members");
    if (typeof members === "string") return { ok: false, error: `discord: ${members}` };
    if (members !== undefined) {
      out.members = members;
      touched = true;
    }
  }

  for (const key of ["joins_today", "leaves_today"] as const) {
    const value = readCount(input, key);
    if (typeof value === "string") return { ok: false, error: `discord: ${value}` };
    if (value !== undefined && value !== null) {
      out[key] = value;
      touched = true;
    } else if (value === null) {
      return { ok: false, error: `discord: ${key} must be a number` };
    }
  }

  if (out.joins_today !== undefined && out.leaves_today !== undefined) {
    out.net_today = discordNet(out.joins_today, out.leaves_today);
    touched = true;
  } else {
    const net = readSigned(input, "net_today");
    if (typeof net === "string") return { ok: false, error: `discord: ${net}` };
    if (net !== undefined) {
      out.net_today = net;
      touched = true;
    }
  }

  const daysRaw = input.days !== undefined ? input.days : input.series;
  if (daysRaw !== undefined) {
    const days = parseDays(daysRaw);
    if (typeof days === "string") return { ok: false, error: `discord: ${days}` };
    out.days = discordSeries(days, today, DISCORD_WINDOW_DAYS);
    touched = true;
  }

  const recentRaw =
    input.recent_events !== undefined ? input.recent_events : input.recent !== undefined ? input.recent : input.events;
  if (recentRaw !== undefined) {
    const events = parseRecentEvents(recentRaw);
    if (typeof events === "string") return { ok: false, error: `discord: ${events}` };
    out.recent_events = normalizeRecentEvents(events, 10);
    touched = true;
  }

  if (!touched) {
    return {
      ok: false,
      error: "discord needs members, joins_today, leaves_today, days or recent_events",
    };
  }

  return { ok: true, discord: out };
}

/**
 * Merges a validated discord update into the previous snapshot. Absent
 * fields keep the previous value; days/recent replace when sent.
 */
export function mergeDiscordSnapshot(
  previous: DiscordSnapshot | null,
  input: DiscordInput,
  updatedAt: string,
  today: string = bucharestToday(),
): DiscordSnapshot {
  const joinsToday = input.joins_today ?? previous?.joins_today ?? null;
  const leavesToday = input.leaves_today ?? previous?.leaves_today ?? null;
  let netToday = input.net_today ?? previous?.net_today ?? null;
  if (joinsToday !== null && leavesToday !== null) netToday = discordNet(joinsToday, leavesToday);
  return {
    members: input.members !== undefined ? input.members : (previous?.members ?? null),
    joins_today: joinsToday,
    leaves_today: leavesToday,
    net_today: netToday,
    days: input.days ? discordSeries(input.days, today, DISCORD_WINDOW_DAYS) : previous ? [...previous.days] : [],
    recent_events: input.recent_events
      ? normalizeRecentEvents(input.recent_events, 10)
      : previous
        ? [...previous.recent_events]
        : [],
    updated_at: updatedAt,
  };
}

/** Deep copy of a discord snapshot (store boundary). */
export function cloneDiscordSnapshot(snapshot: DiscordSnapshot): DiscordSnapshot {
  return {
    ...snapshot,
    days: snapshot.days.map((day) => ({ ...day })),
    recent_events: snapshot.recent_events.map((event) => ({ ...event })),
  };
}
