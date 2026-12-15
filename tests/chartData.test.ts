import { describe, expect, it } from "vitest";
import {
  cumulativeSeries,
  dailyPlatformSeries,
  linePoints,
  smoothPath,
  topClips,
  type DailyPoint,
} from "../lib/chartData";
import type { Platform } from "../lib/types";
import { makeClip } from "./helpers";

// 12:00 Bucharest on 15 Dec 2026.
const NOW = new Date("2026-12-15T10:00:00Z");

function point(key: string, viewsByPlatform: Partial<Record<Platform, number | null>> = {}): DailyPoint {
  const byPlatform = {
    tiktok: { views: viewsByPlatform.tiktok ?? null, likes: null, comments: null, shares: null, saves: null },
    youtube: { views: viewsByPlatform.youtube ?? null, likes: null, comments: null, shares: null, saves: null },
    instagram: { views: viewsByPlatform.instagram ?? null, likes: null, comments: null, shares: null, saves: null },
  };
  const known = [byPlatform.tiktok.views, byPlatform.youtube.views, byPlatform.instagram.views].filter(
    (value): value is number => value !== null,
  );
  return {
    key,
    label: key,
    labelLong: key,
    views: known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null,
    likes: null,
    comments: null,
    byPlatform,
    viewsByPlatform: {
      tiktok: byPlatform.tiktok.views,
      youtube: byPlatform.youtube.views,
      instagram: byPlatform.instagram.views,
    },
    clipsPosted: known.length > 0 ? 1 : 0,
  };
}

describe("dailyPlatformSeries", () => {
  it("sums TikTok + Shorts + Instagram views by Bucharest post day, with per-platform breakdown", () => {
    const clips = [
      makeClip({
        id: "today-a",
        posted_at: "2026-12-15T08:19:00Z", // 10:19 Bucharest
        instagram: { views: 248, likes: 3, comments: 0 },
        tiktok: { views: 9000, likes: 100, comments: 5 },
        youtube: { views: 9000, likes: 90 },
      }),
      makeClip({
        id: "today-b",
        posted_at: "2026-12-15T11:09:00Z", // 13:09 Bucharest
        instagram: { views: 979, likes: 13, comments: 2 },
      }),
      makeClip({
        id: "yesterday",
        posted_at: "2026-12-14T17:50:00Z", // 19:50 Bucharest on the 14th
        instagram: { views: 227, likes: 3, comments: 0 },
      }),
      makeClip({
        id: "tt-only-day",
        posted_at: "2026-12-13T10:00:00Z",
        tiktok: { views: 500 },
      }),
      makeClip({ id: "outside-window", posted_at: "2026-11-01T10:00:00Z", instagram: { views: 1 } }),
      makeClip({ id: "undated", posted_at: "", instagram: { views: 5 } }),
    ];
    const series = dailyPlatformSeries(clips, NOW, 3);
    expect(series.map((day) => day.key)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15"]);
    // 13th has only TikTok numbers: counted in the total, other platforms stay null.
    expect(series[0]?.views).toBe(500);
    expect(series[0]?.viewsByPlatform).toEqual({ tiktok: 500, youtube: null, instagram: null });
    expect(series[0]?.clipsPosted).toBe(1);
    expect(series[1]).toMatchObject({ views: 227, likes: 3, comments: 0, clipsPosted: 1 });
    expect(series[1]?.viewsByPlatform).toEqual({ tiktok: null, youtube: null, instagram: 227 });
    // 15th total = TT 9000 + Shorts 9000 + IG (248 + 979); likes/comments sum across platforms.
    expect(series[2]?.views).toBe(19227);
    expect(series[2]?.viewsByPlatform).toEqual({ tiktok: 9000, youtube: 9000, instagram: 1227 });
    expect(series[2]).toMatchObject({ likes: 3 + 100 + 90 + 13, comments: 0 + 5 + 2, clipsPosted: 2 });
    expect(series[2]?.label).toBe("15 Dec");
  });

  it("defaults to a 14 day window ending today with null gaps on every platform", () => {
    const series = dailyPlatformSeries([], NOW);
    expect(series).toHaveLength(14);
    expect(series[13]?.key).toBe("2026-12-15");
    expect(series.every((day) => day.views === null)).toBe(true);
    expect(series.every((day) => day.viewsByPlatform.tiktok === null && day.viewsByPlatform.youtube === null && day.viewsByPlatform.instagram === null)).toBe(true);
  });
});

describe("cumulativeSeries", () => {
  it("carries the last known total across unknown days", () => {
    const out = cumulativeSeries([point("a"), point("b", { tiktok: 100 }), point("c"), point("d", { tiktok: 23 })]);
    expect(out.map((entry) => entry.cumulative)).toEqual([null, 100, 100, 123]);
    expect(out.map((entry) => entry.views)).toEqual([null, 100, null, 23]);
  });

  it("tracks per-platform cumulative totals independently", () => {
    const out = cumulativeSeries([
      point("a", { tiktok: 100, instagram: 50 }),
      point("b"),
      point("c", { youtube: 23, instagram: 10 }),
    ]);
    expect(out.map((entry) => entry.cumulative)).toEqual([150, 150, 183]);
    expect(out[0]?.cumulativeByPlatform).toEqual({ tiktok: 100, youtube: null, instagram: 50 });
    expect(out[1]?.cumulativeByPlatform).toEqual({ tiktok: 100, youtube: null, instagram: 50 });
    expect(out[2]?.cumulativeByPlatform).toEqual({ tiktok: 100, youtube: 23, instagram: 60 });
  });
});

describe("topClips", () => {
  it("ranks by total views across all platforms, with cross-platform engagement", () => {
    const clips = [
      makeClip({ id: "small", posted_at: "2026-12-15T08:00:00Z", instagram: { views: 100, likes: 5, comments: 5 } }),
      makeClip({
        id: "big",
        posted_at: "2026-12-14T08:00:00Z",
        instagram: { views: 2010, likes: 29, comments: 4 },
        tiktok: { views: 10, likes: 1, comments: 0 },
      }),
      makeClip({ id: "tt-only", posted_at: "2026-12-15T09:00:00Z", tiktok: { views: 99999, likes: 100 } }),
      makeClip({
        id: "combined",
        posted_at: "2026-12-15T09:30:00Z",
        instagram: { views: 500, likes: 10 },
        youtube: { views: 600, likes: 20, comments: null },
      }),
      makeClip({ id: "zero", posted_at: "2026-12-15T09:30:00Z", instagram: { views: 0, likes: 1 } }),
      makeClip({ id: "no-data", posted_at: "2026-12-15T09:30:00Z" }),
    ];
    const top = topClips(clips, 5);
    expect(top.map((entry) => entry.clip.id)).toEqual(["tt-only", "big", "combined", "small"]);
    const big = top.find((entry) => entry.clip.id === "big");
    expect(big?.views).toBe(2020);
    expect(big?.viewsByPlatform).toEqual({ tiktok: 10, youtube: null, instagram: 2010 });
    expect(big?.engagement).toBeCloseTo(34 / 2020);
    const combined = top.find((entry) => entry.clip.id === "combined");
    expect(combined?.views).toBe(1100);
    expect(combined?.likes).toBe(30);
    expect(top.find((entry) => entry.clip.id === "small")?.engagement).toBeCloseTo(0.1);
  });

  it("breaks view ties by newer post, then id, and respects the limit", () => {
    const clips = [
      makeClip({ id: "b-same", posted_at: "2026-12-15T08:00:00Z", instagram: { views: 50 } }),
      makeClip({ id: "a-same", posted_at: "2026-12-15T08:00:00Z", tiktok: { views: 50 } }),
      makeClip({ id: "newer", posted_at: "2026-12-15T12:00:00Z", youtube: { views: 50 } }),
    ];
    expect(topClips(clips, 2).map((entry) => entry.clip.id)).toEqual(["newer", "a-same"]);
  });
});

describe("linePoints and smoothPath", () => {
  it("scales the max to the top and keeps null slots", () => {
    const points = linePoints([null, 50, 100], 100, 80, 0, 10);
    expect(points[0]).toBeNull();
    expect(points[1]).toMatchObject({ x: 50, y: 40, value: 50, index: 1 });
    expect(points[2]).toMatchObject({ x: 100, y: 10, value: 100, index: 2 });
  });

  it("centers a single value and handles all-null input", () => {
    expect(linePoints([7], 100, 80, 0, 0)).toEqual([{ x: 50, y: 0, value: 7, index: 0 }]);
    expect(linePoints([null, null], 100, 80)).toEqual([null, null]);
  });

  it("builds a smooth path through the endpoints", () => {
    const path = smoothPath([
      { x: 0, y: 70 },
      { x: 50, y: 40 },
      { x: 100, y: 10 },
    ]);
    expect(path.startsWith("M0.0 70.0")).toBe(true);
    expect(path).toContain("100.0 10.0");
    expect(path).toContain("C");
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 3, y: 4 }])).toBe("M3.0 4.0");
  });
});
