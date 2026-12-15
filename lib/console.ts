import { secondsAgo } from "./format";
import type { BrandStats, ConsoleHourlyPoint, ConsoleInput, ConsoleSnapshot } from "./types";

/**
 * Live console numbers: panel users/servers pushed from the VPS.
 * Pure validation, hourly-history bucketing and display resolution.
 * A missing count stays null ("no data") — never a fake 0.
 */

type ValidationResult =
  | { ok: true; console: ConsoleInput }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Optional non-negative integer (number or numeric string). Undefined = key absent. */
function readCount(entry: Record<string, unknown>, key: string): number | null | undefined | string {
  const raw = entry[key];
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const value = typeof raw === "string" ? Number(raw.trim()) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return `${key} must be a number or null`;
  if (value < 0) return `${key} must not be negative`;
  return Math.round(value);
}

/**
 * Validates one `console` ingest payload. Accepts `players` or the alias
 * `hosted_players`, and `captured_at` or `updated_at`. At least one of
 * users/servers/players must be a real number.
 */
export function validateConsoleInput(input: unknown): ValidationResult {
  if (!isRecord(input)) return { ok: false, error: "console must be an object" };

  const out: ConsoleInput = {};
  let hasCount = false;

  for (const key of ["users", "servers"] as const) {
    const value = readCount(input, key);
    if (typeof value === "string") return { ok: false, error: value };
    if (value === undefined) continue;
    if (value === null) return { ok: false, error: `${key} must be a number` };
    out[key] = value;
    hasCount = true;
  }

  const playersRaw = input.players !== undefined ? input.players : input.hosted_players;
  if (playersRaw !== undefined) {
    const value = readCount({ players: playersRaw }, "players");
    if (typeof value === "string") return { ok: false, error: value };
    if (value !== undefined) {
      out.players = value;
      if (value !== null) hasCount = true;
    }
  }

  if (!hasCount) return { ok: false, error: "console needs users, servers or players" };

  const capturedRaw = input.captured_at !== undefined ? input.captured_at : input.updated_at;
  if (capturedRaw !== undefined && capturedRaw !== null && capturedRaw !== "") {
    if (typeof capturedRaw !== "string") return { ok: false, error: "captured_at must be an ISO timestamp" };
    const date = new Date(capturedRaw);
    if (Number.isNaN(date.getTime())) return { ok: false, error: "captured_at must be an ISO timestamp" };
    out.captured_at = date.toISOString();
  }

  return { ok: true, console: out };
}

/** Hour bucket key (UTC) for an ISO timestamp, e.g. "2026-12-15T14". */
export function consoleHourKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 13);
}

/**
 * Hourly history for the small console chart: latest snapshot per hour,
 * oldest first, capped to the most recent `limit` hours (default 168 = 7 days).
 * Snapshots with an unparseable time are skipped.
 */
export function hourlyConsoleHistory(
  snapshots: ConsoleSnapshot[],
  limit = 168,
): ConsoleHourlyPoint[] {
  const byHour = new Map<string, ConsoleSnapshot>();
  for (const snapshot of snapshots) {
    const hour = consoleHourKey(snapshot.captured_at);
    if (!hour) continue;
    const current = byHour.get(hour);
    if (!current || snapshot.captured_at >= current.captured_at) byHour.set(hour, snapshot);
  }
  const points: ConsoleHourlyPoint[] = [...byHour.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([hour, snapshot]) => ({
      hour,
      captured_at: snapshot.captured_at,
      users: snapshot.users,
      servers: snapshot.servers,
      players: snapshot.players,
    }));
  const cap = Math.min(24 * 31, Math.max(1, Math.floor(limit) || 168));
  return points.slice(-cap);
}

export type ConsoleDisplay = {
  users: number | null;
  servers: number | null;
  players: number | null;
  /** ISO time of the live console snapshot, or of the fallback brand stats. */
  updated_at: string;
  /** True when a real console push has landed (vs. legacy/fallback stats). */
  live: boolean;
};

/**
 * What the KPI strip shows: live console numbers win per field, legacy
 * brand stats are the graceful fallback when no push has landed yet.
 */
export function resolveConsoleDisplay(
  brand: Pick<BrandStats, "users" | "servers" | "players" | "updated_at">,
  consoleSnapshot: ConsoleSnapshot | null,
): ConsoleDisplay {
  if (!consoleSnapshot) {
    return {
      users: brand.users,
      servers: brand.servers,
      players: brand.players ?? null,
      updated_at: brand.updated_at,
      live: false,
    };
  }
  return {
    users: consoleSnapshot.users ?? brand.users,
    servers: consoleSnapshot.servers ?? brand.servers,
    players: consoleSnapshot.players ?? brand.players ?? null,
    updated_at: consoleSnapshot.updated_at,
    live: true,
  };
}

/** "updated 42s ago" for a console snapshot time; unknown times stay honest. */
export function consoleUpdatedLabel(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return "not connected yet";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "not connected yet";
  return `updated ${secondsAgo(then, nowMs)}`;
}
