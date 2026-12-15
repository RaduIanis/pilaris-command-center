import type { FunnelInput, FunnelSnapshot } from "./types";

/**
 * Conversion funnel: Pilaris accounts created -> accounts that started a server.
 * Pure math and validation for the daily snapshots pushed through
 * POST /api/ingest as `funnel`. A missing rate is always null ("no data"),
 * never 0.
 */

type ValidationResult =
  | { ok: true; funnel: FunnelInput }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A required non-negative integer (number or numeric string). */
function readCount(entry: Record<string, unknown>, key: string): number | string {
  const raw = entry[key];
  if (raw === undefined || raw === null || raw === "") return `${key} is required`;
  const value = typeof raw === "string" ? Number(raw.trim()) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return `${key} must be a number`;
  if (value < 0) return `${key} must not be negative`;
  return Math.round(value);
}

function isRealCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Validates one funnel snapshot from ingest. `today` (YYYY-MM-DD) is used when
 * the payload carries no date. users_with_server may not exceed users_total:
 * the dashboard cannot show a conversion above 100%.
 */
export function validateFunnelInput(input: unknown, today: string): ValidationResult {
  if (!isRecord(input)) return { ok: false, error: "funnel must be an object" };

  const usersTotal = readCount(input, "users_total");
  if (typeof usersTotal === "string") return { ok: false, error: usersTotal };
  const usersWithServer = readCount(input, "users_with_server");
  if (typeof usersWithServer === "string") return { ok: false, error: usersWithServer };
  const serversTotal = readCount(input, "servers_total");
  if (typeof serversTotal === "string") return { ok: false, error: serversTotal };

  if (usersWithServer > usersTotal) {
    return { ok: false, error: "users_with_server cannot be greater than users_total" };
  }

  let date = today;
  if (input.date !== undefined && input.date !== null && input.date !== "") {
    if (typeof input.date !== "string" || !isRealCalendarDate(input.date.trim())) {
      return { ok: false, error: "date must be a real YYYY-MM-DD date" };
    }
    date = input.date.trim();
  }

  return {
    ok: true,
    funnel: {
      date,
      users_total: usersTotal,
      users_with_server: usersWithServer,
      servers_total: serversTotal,
    },
  };
}

/**
 * users_with_server / users_total as a ratio in [0, 1]. Null when there is no
 * snapshot, no users yet, or a field is missing — never a fake 0%.
 * Ratios above 1 (corrupt history) are clamped to 1.
 */
export function conversionRate(
  snapshot: Pick<FunnelSnapshot, "users_total" | "users_with_server"> | null | undefined,
): number | null {
  if (!snapshot) return null;
  const { users_total: total, users_with_server: started } = snapshot;
  if (typeof total !== "number" || typeof started !== "number") return null;
  if (!Number.isFinite(total) || !Number.isFinite(started) || total <= 0 || started < 0) return null;
  return Math.min(1, started / total);
}

/** "no data" when the rate is unknown, otherwise one decimal place, e.g. "28.3%". */
export function formatConversion(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "no data";
  const percent = Math.min(1, Math.max(0, rate)) * 100;
  return `${percent.toFixed(1)}%`;
}

/** Snapshot with the greatest date, or null for an empty history. */
export function latestFunnel(snapshots: FunnelSnapshot[]): FunnelSnapshot | null {
  let latest: FunnelSnapshot | null = null;
  for (const snapshot of snapshots) {
    if (!latest || snapshot.date >= latest.date) latest = snapshot;
  }
  return latest;
}

export type ConversionPoint = {
  date: string;
  rate: number;
  users_total: number;
  users_with_server: number;
};

/**
 * Time series for the sparkline: one point per snapshot that has a real rate,
 * oldest first. Snapshots with no users (rate unknown) are skipped, not zeroed.
 */
export function conversionSeries(snapshots: FunnelSnapshot[]): ConversionPoint[] {
  const points: ConversionPoint[] = [];
  for (const snapshot of [...snapshots].sort((a, b) => a.date.localeCompare(b.date))) {
    const rate = conversionRate(snapshot);
    if (rate === null) continue;
    points.push({
      date: snapshot.date,
      rate,
      users_total: snapshot.users_total,
      users_with_server: snapshot.users_with_server,
    });
  }
  return points;
}
