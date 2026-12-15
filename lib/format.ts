export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en").format(Math.round(value));
}

/**
 * Exact (never abbreviated) rendering of a count. With `decimals` 0 the
 * value is rounded to the integer shown; with decimals > 0 it keeps exactly
 * that many fraction digits (averages, percentages). Negative or non-finite
 * input renders as 0.
 */
export function formatExact(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

/**
 * Characters of the exact (never abbreviated) rendering of a non-negative
 * count, e.g. 17142 -> ["1", "7", ",", "1", "4", "2"]. Used by the odometer
 * counter so every digit rolls on its own. Non-finite or negative input is
 * clamped to 0 rather than inventing a sign.
 */
export function exactNumberChars(value: number, decimals = 0): string[] {
  return [...formatExact(value, decimals)];
}

export type OdometerColumn = {
  /** "0".."9" for a digit column, or the separator character itself (e.g. ","). */
  char: string;
  /** The digit this column must settle on; null for separators. */
  digit: number | null;
  /** Position from the right (0 = units); null for separators. Stable across digit-count changes. */
  positionFromRight: number | null;
};

/**
 * Left-to-right columns for the odometer rendering of an exact count: every
 * digit column knows both its digit and its position from the right, so the
 * first (most significant) digit is never confused with the units column.
 */
export function odometerDigitColumns(value: number, decimals = 0): OdometerColumn[] {
  const chars = exactNumberChars(value, decimals);
  const digitCount = chars.filter((char) => char >= "0" && char <= "9").length;
  let digitIndex = -1;
  return chars.map((char) => {
    if (char < "0" || char > "9") {
      return { char, digit: null, positionFromRight: null };
    }
    digitIndex += 1;
    return {
      char,
      digit: Number(char),
      positionFromRight: digitCount - 1 - digitIndex,
    };
  });
}

export function formatDelta(today: number, yesterday: number): {
  text: string;
  direction: "up" | "down" | "flat";
} {
  if (yesterday <= 0) {
    return { text: today > 0 ? "new" : "0%", direction: today > 0 ? "up" : "flat" };
  }
  const change = ((today - yesterday) / yesterday) * 100;
  const rounded = Math.abs(change) < 0.05 ? 0 : change;
  const direction = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return { text: `${sign}${Math.abs(rounded).toFixed(1)}%`, direction };
}

/** Age label for a clip post time that may be unknown (empty/invalid = "unknown date", never a guessed age). */
export function postedAgeLabel(iso: string | null | undefined, now = Date.now()): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "unknown date";
  return timeAgo(iso, now);
}

export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "unknown";
  const diff = Math.max(0, now - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

export function timeUntil(iso: string | null, now = Date.now()): string {
  if (!iso) return "not scheduled";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "unknown";
  const diff = then - now;
  if (diff <= 0) return "due now";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `in ${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours}h`;
  return `in ${Math.floor(hours / 24)}d`;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Bucharest",
});

const shortDateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Bucharest",
});

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Europe/Bucharest",
});

export function longDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function shortDate(iso: string): string {
  return shortDateFmt.format(new Date(iso));
}

export function clockTime(iso: string): string {
  return clockFmt.format(new Date(iso));
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dayOffset(days: number, from = new Date()): string {
  const date = new Date(from);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

export function todayIso(): string {
  return isoDay(new Date());
}

const bucharestDayFmt = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Bucharest",
});

/** Calendar day in Bucharest as YYYY-MM-DD. */
export function bucharestToday(from = new Date()): string {
  return bucharestDayFmt.format(from);
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "--";
  return `0:${String(Math.round(seconds)).padStart(2, "0")}`;
}

/** Direction of a number change against its previous value. No previous value means no direction. */
export function countDirection(
  previous: number | null | undefined,
  next: number,
): "up" | "down" | "flat" {
  if (previous === null || previous === undefined || !Number.isFinite(previous)) return "flat";
  if (!Number.isFinite(next)) return "flat";
  if (next > previous) return "up";
  if (next < previous) return "down";
  return "flat";
}

/** Classic ease-out cubic for count animations. Input is clamped to [0, 1]. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/** "4s ago" / "2m ago" / "3h ago" / "1d ago" — second granularity for the live indicator. */
export function secondsAgo(fromMs: number, nowMs = Date.now()): string {
  if (!Number.isFinite(fromMs)) return "unknown";
  const diff = Math.max(0, nowMs - fromMs);
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
