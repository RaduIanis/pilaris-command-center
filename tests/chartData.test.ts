import { describe, expect, it } from "vitest";
import {
  cumulativeSeries,
  dailyInstagramSeries,
  linePoints,
  smoothPath,
  topInstagramClips,
  type DailyPoint,
} from "../lib/chartData";
import { makeClip } from "./helpers";

// 12:00 Bucharest on 15 Dec 2026.
const NOW = new Date("2026-12-15T10:00:00Z");

function point(key: string, views: number | null): DailyPoint {
  return { key, label: key, labelLong: key, views, likes: null, comments: null, clipsPosted: views === null ? 0 : 1 };
}

describe("dailyInstagramSeries", () => {
  it("sums Instagram views only, by Bucharest post day, with null gaps", () => {
    const clips = [
      makeClip({
        id: "today-a",
        posted_at: "2026-12-15T08:19:00Z", // 10:19 Bucharest
        instagram: { views: 248, likes: 3, comments: 0 },
        tiktok: { views: 9000 },
        youtube: { views: 9000 },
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
        id: "no-ig-numbers",
        posted_at: "2026-12-13T10:00:00Z",
        tiktok: { views: 500 },
      }),
      makeClip({ id: "outside-window", posted_at: "2026-11-01T10:00:00Z", instagram: { views: 1 } }),
      makeClip({ id: "undated", posted_at: "", instagram: { views: 5 } }),
    ];
    const series = dailyInstagramSeries(clips, NOW, 3);
    expect(series.map((day) => day.key)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15"]);
    // 13th has a clip but no Instagram numbers: counted, views stay null.
    expect(series[0]?.views).toBeNull();
    expect(series[0]?.clipsPosted).toBe(1);
    expect(series[1]).toMatchObject({ views: 227, likes: 3, comments: 0, clipsPosted: 1 });
    expect(series[2]).toMatchObject({ views: 1227, likes: 16, comments: 2, clipsPosted: 2 });
    expect(series[2]?.label).toBe("15 Dec");
  });

  it("defaults to a 14 day window ending today", () => {
    const series = dailyInstagramSeries([], NOW);
    expect(series).toHaveLength(14);
    expect(series[13]?.key).toBe("2026-12-15");
    expect(series.every((day) => day.views === null)).toBe(true);
  });
});

describe("cumulativeSeries", () => {
  it("carries the last known total across unknown days", () => {
    const out = cumulativeSeries([point("a", null), point("b", 100), point("c", null), point("d", 23)]);
    expect(out.map((entry) => entry.cumulative)).toEqual([null, 100, 100, 123]);
    expect(out.map((entry) => entry.views)).toEqual([null, 100, null, 23]);
  });
});

describe("topInstagramClips", () => {
  it("ranks by Instagram views with IG engagement, excluding no-data clips", () => {
    const clips = [
      makeClip({ id: "small", posted_at: "2026-12-15T08:00:00Z", instagram: { views: 100, likes: 5, comments: 5 } }),
      makeClip({ id: "big", posted_at: "2026-12-14T08:00:00Z", instagram: { views: 2010, likes: 29, comments: 4 } }),
      makeClip({ id: "no-ig", posted_at: "2026-12-15T09:00:00Z", tiktok: { views: 99999 } }),
      makeClip({ id: "zero", posted_at: "2026-12-15T09:30:00Z", instagram: { views: 0, likes: 1 } }),
    ];
    const top = topInstagramClips(clips, 5);
    expect(top.map((entry) => entry.clip.id)).toEqual(["big", "small"]);
    expect(top[0]?.engagement).toBeCloseTo(33 / 2010);
    expect(top[0]?.likes).toBe(29);
    expect(top[1]?.engagement).toBeCloseTo(0.1);
  });

  it("breaks view ties by newer post, then id, and respects the limit", () => {
    const clips = [
      makeClip({ id: "b-same", posted_at: "2026-12-15T08:00:00Z", instagram: { views: 50 } }),
      makeClip({ id: "a-same", posted_at: "2026-12-15T08:00:00Z", instagram: { views: 50 } }),
      makeClip({ id: "newer", posted_at: "2026-12-15T12:00:00Z", instagram: { views: 50 } }),
    ];
    expect(topInstagramClips(clips, 2).map((entry) => entry.clip.id)).toEqual(["newer", "a-same"]);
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
