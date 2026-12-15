import { bucharestDay } from "./periods";

/**
 * Dates for live-feed items, per platform:
 *
 * - Instagram items carry `taken_at` (ISO 8601) and a `local` Bucharest
 *   wall-clock string ("2026-12-15 16:51"); `taken_at` wins, `local` is the
 *   fallback when `taken_at` is missing or invalid.
 * - TikTok items carry only a display date with no year ("Dec 15, 1:11 PM",
 *   with a narrow no-break space before PM/AM in the real feed). The time is
 *   Bucharest wall-clock time, so the parsed calendar day is the post day and
 *   only the year has to be inferred (see parseTikTokDate).
 * - YouTube Shorts items carry no date at all. They are dated only by
 *   matching them to a saved clip or a dated TikTok/Instagram item of the
 *   same creative (see lib/liveMerge.ts); unparseable or missing dates stay
 *   null here and are never guessed.
 */

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

const bucharestPartsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Bucharest",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Offset (ms) of Europe/Bucharest wall time ahead of UTC at an instant. */
function bucharestOffsetMs(utcMs: number): number {
  const parts: Record<string, string> = {};
  for (const part of bucharestPartsFmt.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** The UTC instant for a Europe/Bucharest wall-clock time. */
export function bucharestWallToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): Date {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let utc = wallAsUtc;
  for (let i = 0; i < 3; i += 1) {
    const next = wallAsUtc - bucharestOffsetMs(utc);
    if (next === utc) break;
    utc = next;
  }
  return new Date(utc);
}

export type ParsedLiveDate = {
  /** Post instant as an ISO string. */
  iso: string;
  /** Bucharest calendar day (YYYY-MM-DD) of the post. */
  day: string;
};

function validParts(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/**
 * Parses a Bucharest wall-clock string such as the Instagram `local` field
 * ("2026-12-15 16:51", seconds optional). Returns null when it does not parse.
 */
export function parseBucharestWall(text: string | null | undefined): ParsedLiveDate | null {
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  if (!validParts(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;
  return {
    iso: bucharestWallToUtc(year, month, day, hour, minute, second).toISOString(),
    day: `${year}-${pad(month)}-${pad(day)}`,
  };
}

const MONTH_BY_PREFIX: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * A future-dated candidate is still accepted as "this post" when it is at
 * most this far ahead of the reference instant, to absorb clock skew between
 * the feed's Bucharest wall times and the reference timestamp.
 */
const FUTURE_TOLERANCE_MS = 48 * 3_600_000;

/**
 * Parses a TikTok display date such as "Dec 15, 1:11 PM" (the real feed uses
 * a narrow no-break space before PM). The wall time is Europe/Bucharest, so
 * the calendar day comes straight from the string. When no year is present
 * it is inferred as the most recent candidate year whose instant is not
 * ahead of `reference` (plus a small tolerance for clock skew), which puts a
 * "Dec 31" post seen on Jan 2 in the previous year. An explicit year in the
 * string wins. Returns null for anything unparseable.
 */
export function parseTikTokDate(
  text: string | null | undefined,
  reference: Date = new Date(),
): ParsedLiveDate | null {
  if (!text) return null;
  const cleaned = text.replace(/[\u202f\u2007\u2009\u00a0]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  // Tolerate a full ISO timestamp if the feed ever sends one.
  if (/^\d{4}-\d{2}-\d{2}T/.test(cleaned)) {
    const date = new Date(cleaned);
    if (!Number.isNaN(date.getTime())) {
      return { iso: date.toISOString(), day: bucharestDay(date.toISOString()) };
    }
    return null;
  }

  const match =
    /^([A-Za-z]+)\.?[ ]+(\d{1,2})(?:,?[ ]+(\d{4}))?(?:,?[ ]+(\d{1,2}):(\d{2})(?::(\d{2}))?[ ]*([AaPp][Mm])?)?/.exec(
      cleaned,
    );
  if (!match) return null;

  const month = MONTH_BY_PREFIX[(match[1] ?? "").slice(0, 3).toLowerCase()];
  const dayNum = Number(match[2]);
  if (month === undefined || !validParts(2001, month, dayNum)) return null;

  let hour = match[4] !== undefined ? Number(match[4]) : 12;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;
  const meridiem = (match[7] ?? "").toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const build = (year: number): ParsedLiveDate => ({
    iso: bucharestWallToUtc(year, month, dayNum, hour, minute, second).toISOString(),
    day: `${year}-${pad(month)}-${pad(dayNum)}`,
  });

  if (match[3] !== undefined) {
    const year = Number(match[3]);
    return validParts(year, month, dayNum) ? build(year) : null;
  }

  const referenceMs = reference.getTime();
  if (!Number.isFinite(referenceMs)) return null;
  const referenceYear = Number(bucharestDay(reference.toISOString()).slice(0, 4));
  let chosen: ParsedLiveDate | null = null;
  for (const year of [referenceYear - 1, referenceYear, referenceYear + 1]) {
    if (!validParts(year, month, dayNum)) continue;
    const candidate = build(year);
    const candidateMs = new Date(candidate.iso).getTime();
    if (candidateMs <= referenceMs + FUTURE_TOLERANCE_MS) chosen = candidate;
  }
  return chosen;
}

/** Parses a feed duration label ("00:08", "1:23") into seconds. Null when unparseable. */
export function parseDurationLabel(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (second > 59) return null;
  if (match[3] !== undefined) {
    const third = Number(match[3]);
    if (third > 59) return null;
    return first * 3_600 + second * 60 + third;
  }
  return first * 60 + second;
}
