import { bucharestWallToUtc } from "./liveDates";
import { bucharestDay } from "./periods";

/**
 * Daily posting schedule (Europe/Bucharest) shown as the home timeline.
 *
 * Video slots are one batch posted to TikTok + YouTube Shorts + Instagram;
 * reddit slots are text-only and secondary. A video slot is COMPLETED when a
 * clip posted today (Bucharest day of `now`) falls at/after the slot time
 * minus SLOT_EARLY_MATCH_MINUTES and before the next video slot — each clip
 * claims at most one slot (the closest eligible one), so a late extra post
 * never marks an earlier empty slot done. Reddit slots complete the same way
 * from saved job runs whose cron_id mentions "reddit"; with no such runs they
 * are purely informational. A slot with no match is POSTING while `now` is in
 * [slot, slot + POSTING_WINDOW_MINUTES), and UPCOMING otherwise.
 */

export type SlotKind = "video" | "reddit";

export type SlotStatus = "completed" | "posting" | "upcoming";

export type PostingSlot = {
  id: string;
  kind: SlotKind;
  /** Bucharest wall-clock "HH:MM". */
  time: string;
  /** Minutes since Bucharest midnight. */
  minutes: number;
  channels: string[];
};

export const SLOT_EARLY_MATCH_MINUTES = 10;
export const POSTING_WINDOW_MINUTES = 25;

export const POSTING_SLOTS: PostingSlot[] = [
  { id: "video-1015", kind: "video", time: "10:15", minutes: 615, channels: ["TikTok", "YouTube Shorts", "Instagram"] },
  { id: "reddit-1025", kind: "reddit", time: "10:25", minutes: 625, channels: ["Reddit"] },
  { id: "reddit-1225", kind: "reddit", time: "12:25", minutes: 745, channels: ["Reddit"] },
  { id: "video-1305", kind: "video", time: "13:05", minutes: 785, channels: ["TikTok", "YouTube Shorts", "Instagram"] },
  { id: "reddit-1725", kind: "reddit", time: "17:25", minutes: 1045, channels: ["Reddit"] },
  { id: "video-1940", kind: "video", time: "19:40", minutes: 1180, channels: ["TikTok", "YouTube Shorts", "Instagram"] },
];

/** A clip post that can complete a video slot: hook text + ISO post instant. */
export type SlotEvent = { hook: string; posted_at: string };

/** A saved job run that can complete a reddit slot. */
export type SlotRunLike = { cron_id: string; ran_at: string; status?: string };

export type SlotState = {
  slot: PostingSlot;
  status: SlotStatus;
  /** Hook of the matched clip (video slots), else null. */
  clipHook: string | null;
  /** ISO post instant of the matched clip, else null. */
  clipPostedAt: string | null;
  /** ISO run instant of the matched reddit run, else null. */
  runAt: string | null;
};

export type DayTimeline = {
  /** Bucharest day (YYYY-MM-DD) the timeline describes. */
  day: string;
  /** Minutes (with seconds) since Bucharest midnight, clamped to [0, 1440]. */
  nowMinutes: number;
  /** "HH:MM" Bucharest wall clock for `now`. */
  nowLabel: string;
  /** nowMinutes / 1440 clamped to [0, 1]. */
  progress: number;
  slots: SlotState[];
};

const pad = (value: number): string => String(value).padStart(2, "0");

/** "HH:MM" for a minutes-of-day value (1440 wraps to "00:00" of the next day, shown as "24:00" only via label). */
export function formatSlotMinutes(minutes: number): string {
  const total = Math.floor(minutes);
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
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

/** Minutes (with seconds) since Bucharest midnight for an instant. */
export function bucharestMinutesOfDay(date: Date): number {
  const parts: Record<string, string> = {};
  for (const part of bucharestPartsFmt.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const hour = Number(parts.hour ?? 0) % 24;
  const minute = Number(parts.minute ?? 0);
  const second = Number(parts.second ?? 0);
  return hour * 60 + minute + second / 60;
}

/** "HH:MM" Bucharest wall clock for an instant. */
export function bucharestClockLabel(date: Date): string {
  return formatSlotMinutes(Math.floor(bucharestMinutesOfDay(date)));
}

/** The UTC instant of a slot time on a Bucharest day ("YYYY-MM-DD"). */
export function slotInstant(day: string, slot: PostingSlot): Date {
  const [year = 1970, month = 1, dayOfMonth = 1] = day.split("-").map(Number);
  const hour = Math.floor(slot.minutes / 60);
  const minute = slot.minutes % 60;
  return bucharestWallToUtc(year, month, dayOfMonth, hour, minute, 0);
}

/** True for saved job runs that belong to the reddit poster. */
export function isRedditRun(run: SlotRunLike): boolean {
  return run.cron_id.toLowerCase().includes("reddit");
}

type TimedItem<T> = { item: T; atMs: number };

/**
 * Assigns each timed item to at most one slot of its kind: the latest slot
 * whose [slot - early, next slot) window contains the item. Items outside
 * every window (wrong day is filtered by the caller) claim nothing.
 */
function matchItems<T>(
  items: TimedItem<T>[],
  slots: PostingSlot[],
  dayStartMs: number,
): Map<string, T> {
  const matched = new Map<string, T>();
  const sorted = [...items].sort((a, b) => a.atMs - b.atMs);
  for (const { item, atMs } of sorted) {
    let bestId: string | null = null;
    let bestMinutes = -1;
    slots.forEach((slot, index) => {
      if (matched.has(slot.id)) return;
      const slotMs = dayStartMs + slot.minutes * 60_000;
      const next = slots[index + 1];
      const nextMs = next ? dayStartMs + next.minutes * 60_000 : Number.POSITIVE_INFINITY;
      if (atMs >= slotMs - SLOT_EARLY_MATCH_MINUTES * 60_000 && atMs < nextMs) {
        if (slot.minutes > bestMinutes) {
          bestMinutes = slot.minutes;
          bestId = slot.id;
        }
      }
    });
    if (bestId !== null) matched.set(bestId, item);
  }
  return matched;
}

/** Builds the timeline slot states for the Bucharest day containing `now`. */
export function buildDayTimeline(
  now: Date,
  events: SlotEvent[] = [],
  runs: SlotRunLike[] = [],
): DayTimeline {
  const day = bucharestDay(now.toISOString());
  const [year = 1970, month = 1, dayOfMonth = 1] = day.split("-").map(Number);
  const dayStartMs = bucharestWallToUtc(year, month, dayOfMonth, 0, 0, 0).getTime();
  const nowMs = now.getTime();

  const videoSlots = POSTING_SLOTS.filter((slot) => slot.kind === "video");
  const redditSlots = POSTING_SLOTS.filter((slot) => slot.kind === "reddit");

  const clipItems: TimedItem<SlotEvent>[] = [];
  for (const event of events) {
    const atMs = new Date(event.posted_at).getTime();
    if (!Number.isFinite(atMs)) continue;
    if (bucharestDay(new Date(atMs).toISOString()) !== day) continue;
    clipItems.push({ item: event, atMs });
  }
  const clipMatch = matchItems(clipItems, videoSlots, dayStartMs);

  const runItems: TimedItem<SlotRunLike>[] = [];
  for (const run of runs) {
    if (!isRedditRun(run)) continue;
    const atMs = new Date(run.ran_at).getTime();
    if (!Number.isFinite(atMs)) continue;
    if (bucharestDay(new Date(atMs).toISOString()) !== day) continue;
    runItems.push({ item: run, atMs });
  }
  const runMatch = matchItems(runItems, redditSlots, dayStartMs);

  const slots: SlotState[] = POSTING_SLOTS.map((slot) => {
    const clip = slot.kind === "video" ? clipMatch.get(slot.id) : undefined;
    const run = slot.kind === "reddit" ? runMatch.get(slot.id) : undefined;
    const slotMs = dayStartMs + slot.minutes * 60_000;
    const status: SlotStatus =
      clip || run
        ? "completed"
        : nowMs >= slotMs && nowMs < slotMs + POSTING_WINDOW_MINUTES * 60_000
          ? "posting"
          : "upcoming";
    return {
      slot,
      status,
      clipHook: clip?.hook ?? null,
      clipPostedAt: clip?.posted_at ?? null,
      runAt: run?.ran_at ?? null,
    };
  });

  const nowMinutes = Math.min(1440, Math.max(0, bucharestMinutesOfDay(now)));
  return { day, nowMinutes, nowLabel: bucharestClockLabel(now), progress: nowMinutes / 1440, slots };
}
