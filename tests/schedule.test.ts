import { describe, expect, it } from "vitest";
import {
  POSTING_SLOTS,
  SLOT_EARLY_MATCH_MINUTES,
  POSTING_WINDOW_MINUTES,
  buildDayTimeline,
  bucharestClockLabel,
  formatSlotMinutes,
  isRedditRun,
  type SlotEvent,
  type SlotRunLike,
} from "../lib/schedule";

// December in Bucharest is UTC+2, so 10:00 Bucharest = 08:00Z.
const at = (utc: string) => new Date(`2026-12-15T${utc}Z`);

function stateAt(timeline: ReturnType<typeof buildDayTimeline>, id: string) {
  const found = timeline.slots.find((slot) => slot.slot.id === id);
  if (!found) throw new Error(`no slot ${id}`);
  return found;
}

describe("POSTING_SLOTS config", () => {
  it("holds the three video batches and three reddit slots with channels", () => {
    expect(POSTING_SLOTS.map((slot) => slot.time)).toEqual(["10:15", "10:25", "12:25", "13:05", "17:25", "19:40"]);
    const video = POSTING_SLOTS.filter((slot) => slot.kind === "video");
    expect(video.map((slot) => slot.time)).toEqual(["10:15", "13:05", "19:40"]);
    for (const slot of video) {
      expect(slot.channels).toEqual(["TikTok", "YouTube Shorts", "Instagram"]);
    }
    const reddit = POSTING_SLOTS.filter((slot) => slot.kind === "reddit");
    expect(reddit.map((slot) => slot.time)).toEqual(["10:25", "12:25", "17:25"]);
    for (const slot of reddit) expect(slot.channels).toEqual(["Reddit"]);
    expect(SLOT_EARLY_MATCH_MINUTES).toBe(10);
    expect(POSTING_WINDOW_MINUTES).toBe(25);
  });
});

describe("buildDayTimeline status", () => {
  it("is upcoming before the slot when nothing matched", () => {
    const timeline = buildDayTimeline(at("08:00")); // 10:00 Bucharest
    expect(stateAt(timeline, "video-1015").status).toBe("upcoming");
    expect(stateAt(timeline, "video-1940").status).toBe("upcoming");
  });

  it("is posting inside the 25 minute window", () => {
    expect(stateAt(buildDayTimeline(at("08:15")), "video-1015").status).toBe("posting"); // exactly 10:15
    expect(stateAt(buildDayTimeline(at("08:39")), "video-1015").status).toBe("posting"); // 10:39
    expect(stateAt(buildDayTimeline(at("08:40")), "video-1015").status).toBe("upcoming"); // window over
  });

  it("is completed when a clip posts at/after slot minus 10 minutes", () => {
    // 10:19 Bucharest post for the 10:15 slot; checked while still posting.
    const events: SlotEvent[] = [{ hook: "morning clip", posted_at: "2026-12-15T08:19:00Z" }];
    const timeline = buildDayTimeline(at("08:20"), events);
    const slot = stateAt(timeline, "video-1015");
    expect(slot.status).toBe("completed");
    expect(slot.clipHook).toBe("morning clip");
    expect(slot.clipPostedAt).toBe("2026-12-15T08:19:00Z");
  });

  it("accepts a clip up to 10 minutes early, and not earlier", () => {
    const early: SlotEvent[] = [{ hook: "early", posted_at: "2026-12-15T08:07:00Z" }]; // 10:07
    expect(stateAt(buildDayTimeline(at("07:00"), early), "video-1015").status).toBe("completed");
    const tooEarly: SlotEvent[] = [{ hook: "too early", posted_at: "2026-12-15T08:04:00Z" }]; // 10:04
    expect(stateAt(buildDayTimeline(at("07:00"), tooEarly), "video-1015").status).toBe("upcoming");
  });

  it("assigns a lone late clip to the closest preceding slot only", () => {
    // Only a 16:51 post exists today (15 Dec live feed shape): it belongs to
    // no listed slot window start... it falls in the 13:05 slot's tail window
    // [12:55, 19:40), so 13:05 completes and 10:15 does not.
    const events: SlotEvent[] = [{ hook: "afternoon", posted_at: "2026-12-15T14:51:00Z" }]; // 16:51
    const timeline = buildDayTimeline(at("17:40"), events); // 19:40 Bucharest
    expect(stateAt(timeline, "video-1015").status).toBe("upcoming");
    expect(stateAt(timeline, "video-1305").status).toBe("completed");
    expect(stateAt(timeline, "video-1305").clipHook).toBe("afternoon");
    // 19:40 slot is exactly at its start with no matching clip: posting.
    expect(stateAt(timeline, "video-1940").status).toBe("posting");
  });

  it("ignores clips from other Bucharest days and invalid timestamps", () => {
    const events: SlotEvent[] = [
      { hook: "yesterday", posted_at: "2026-12-14T08:19:00Z" },
      { hook: "garbage", posted_at: "not-a-date" },
    ];
    const timeline = buildDayTimeline(at("08:20"), events);
    expect(stateAt(timeline, "video-1015").status).toBe("posting");
  });

  it("marks the real 15 Dec live shape: 10:19 and 13:09 done, 19:40 posting at 19:40", () => {
    const events: SlotEvent[] = [
      { hook: "after school", posted_at: "2026-12-15T08:19:23Z" }, // 10:19 Bucharest
      { hook: "before school", posted_at: "2026-12-15T11:09:46Z" }, // 13:09 Bucharest
      { hook: "aternos slept", posted_at: "2026-12-15T14:51:52Z" }, // 16:51 Bucharest
    ];
    const timeline = buildDayTimeline(at("17:40"), events); // 19:40 Bucharest
    expect(stateAt(timeline, "video-1015").status).toBe("completed");
    expect(stateAt(timeline, "video-1305").status).toBe("completed");
    expect(stateAt(timeline, "video-1940").status).toBe("posting");
    expect(timeline.nowLabel).toBe("19:40");
  });
});

describe("reddit slots from saved runs", () => {
  it("completes from a reddit run near the slot and ignores other jobs", () => {
    const runs: SlotRunLike[] = [
      { cron_id: "clip-post-1015", ran_at: "2026-12-15T08:16:00Z" },
      { cron_id: "reddit-pilaris", ran_at: "2026-12-15T10:20:00Z" }, // 12:20 Bucharest
    ];
    const timeline = buildDayTimeline(at("11:00"), [], runs); // 13:00 Bucharest
    expect(stateAt(timeline, "reddit-1225").status).toBe("completed");
    expect(stateAt(timeline, "reddit-1225").runAt).toBe("2026-12-15T10:20:00Z");
    expect(stateAt(timeline, "reddit-1025").status).toBe("upcoming");
    expect(stateAt(timeline, "reddit-1725").status).toBe("upcoming");
  });

  it("shows posting in the reddit window with no run (informational)", () => {
    const timeline = buildDayTimeline(at("08:27")); // 10:27 Bucharest
    expect(stateAt(timeline, "reddit-1025").status).toBe("posting");
  });

  it("isRedditRun matches cron ids mentioning reddit", () => {
    expect(isRedditRun({ cron_id: "Reddit-Daily", ran_at: "" })).toBe(true);
    expect(isRedditRun({ cron_id: "clip-post-1015", ran_at: "" })).toBe(false);
  });
});

describe("day progress helpers", () => {
  it("reports Bucharest now label and progress at noon", () => {
    const timeline = buildDayTimeline(at("10:00")); // 12:00 Bucharest
    expect(timeline.day).toBe("2026-12-15");
    expect(timeline.nowLabel).toBe("12:00");
    expect(timeline.progress).toBeCloseTo(0.5);
  });

  it("formats slot minutes", () => {
    expect(formatSlotMinutes(615)).toBe("10:15");
    expect(formatSlotMinutes(1205)).toBe("20:05");
    expect(bucharestClockLabel(at("17:40"))).toBe("19:40");
  });
});
