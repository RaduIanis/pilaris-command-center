import { describe, expect, it } from "vitest";
import {
  bucharestWallToUtc,
  parseBucharestWall,
  parseDurationLabel,
  parseTikTokDate,
} from "../lib/liveDates";

// Tuesday 15 Dec 2026, 14:00 in Bucharest (EET, UTC+2).
const REF_WINTER = new Date("2026-12-15T12:00:00Z");
// Wednesday 1 Jul 2026, 22:00 in Bucharest (EEST, UTC+3).
const REF_SUMMER = new Date("2026-07-01T19:00:00Z");

describe("parseTikTokDate", () => {
  it("parses the real feed shape into a Bucharest day and instant", () => {
    const parsed = parseTikTokDate("Dec 15, 1:11 PM", REF_WINTER);
    expect(parsed?.day).toBe("2026-12-15");
    expect(parsed?.iso).toBe("2026-12-15T11:11:00.000Z"); // 13:11 Bucharest
  });

  it("tolerates the narrow no-break space before PM/AM in the real feed", () => {
    const parsed = parseTikTokDate("Dec 15, 1:11\u202fPM", REF_WINTER);
    expect(parsed?.day).toBe("2026-12-15");
    expect(parsed?.iso).toBe("2026-12-15T11:11:00.000Z");
  });

  it("uses UTC+3 in summer (EEST)", () => {
    const parsed = parseTikTokDate("Jul 1, 10:00 PM", REF_SUMMER);
    expect(parsed?.day).toBe("2026-07-01");
    expect(parsed?.iso).toBe("2026-07-01T19:00:00.000Z");
  });

  it("handles 12 AM / 12 PM edges while keeping the stated calendar day", () => {
    expect(parseTikTokDate("Dec 15, 12:05 AM", REF_WINTER)?.day).toBe("2026-12-15");
    expect(parseTikTokDate("Dec 15, 12:05 AM", REF_WINTER)?.iso).toBe("2026-12-14T22:05:00.000Z");
    expect(parseTikTokDate("Dec 15, 12:05 PM", REF_WINTER)?.iso).toBe("2026-12-15T10:05:00.000Z");
  });

  it("infers the year as the most recent not-future candidate (Dec seen in Jan)", () => {
    const ref = new Date("2027-01-02T12:00:00Z");
    expect(parseTikTokDate("Dec 31, 11:00 PM", ref)?.day).toBe("2026-12-31");
    expect(parseTikTokDate("Jan 1, 10:00 AM", ref)?.day).toBe("2027-01-01");
    expect(parseTikTokDate("Jan 2, 10:00 AM", ref)?.day).toBe("2027-01-02");
  });

  it("keeps an explicit year when present", () => {
    expect(parseTikTokDate("Dec 15, 2025, 1:11 PM", REF_WINTER)?.day).toBe("2025-12-15");
  });

  it("returns null for unparseable dates instead of guessing", () => {
    for (const bad of ["", "garbage", "Dec 99, 1:11 PM", "Foo 15, 1:11 PM", "15 Dec, 1:11 PM"]) {
      expect(parseTikTokDate(bad, REF_WINTER)).toBeNull();
    }
    expect(parseTikTokDate(null, REF_WINTER)).toBeNull();
    expect(parseTikTokDate(undefined, REF_WINTER)).toBeNull();
  });
});

describe("parseBucharestWall (Instagram local fallback)", () => {
  it("parses the feed local format", () => {
    expect(parseBucharestWall("2026-12-15 16:51")).toEqual({
      iso: "2026-12-15T14:51:00.000Z",
      day: "2026-12-15",
    });
    expect(parseBucharestWall("2026-07-01 23:30")?.iso).toBe("2026-07-01T20:30:00.000Z");
  });

  it("returns null for junk", () => {
    expect(parseBucharestWall("")).toBeNull();
    expect(parseBucharestWall(null)).toBeNull();
    expect(parseBucharestWall("2026-13-40 25:99")).toBeNull();
    expect(parseBucharestWall("yesterday")).toBeNull();
  });
});

describe("bucharestWallToUtc", () => {
  it("applies EET (+2) in winter and EEST (+3) in summer", () => {
    expect(bucharestWallToUtc(2026, 12, 15, 13, 11).toISOString()).toBe("2026-12-15T11:11:00.000Z");
    expect(bucharestWallToUtc(2026, 7, 1, 22, 0).toISOString()).toBe("2026-07-01T19:00:00.000Z");
  });
});

describe("parseDurationLabel", () => {
  it("parses mm:ss and hh:mm:ss labels", () => {
    expect(parseDurationLabel("00:08")).toBe(8);
    expect(parseDurationLabel("1:23")).toBe(83);
    expect(parseDurationLabel("00:08:12")).toBe(492);
  });

  it("returns null for junk", () => {
    expect(parseDurationLabel("")).toBeNull();
    expect(parseDurationLabel(null)).toBeNull();
    expect(parseDurationLabel("8s")).toBeNull();
    expect(parseDurationLabel("00:75")).toBeNull();
  });
});
