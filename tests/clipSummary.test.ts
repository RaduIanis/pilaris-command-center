import { describe, expect, it } from "vitest";
import {
  clipPlatformRows,
  clipSummary,
  formatMetricValue,
  PLATFORM_BADGE,
  platformTotals,
} from "../lib/stats";
import { makeClip } from "./helpers";

describe("clipSummary", () => {
  it("sums total views (and the other metrics) across TikTok + Shorts + Instagram", () => {
    const clip = makeClip({
      id: "all-three",
      posted_at: "2026-12-15T08:00:00Z",
      tiktok: { views: 100, likes: 10, comments: 2, shares: 1, saves: 3 },
      youtube: { views: 50, likes: 5, comments: null, shares: null, saves: 2 },
      instagram: { views: 200, likes: 20, comments: 4, shares: 3, saves: null },
    });
    const summary = clipSummary(clip.stats);
    expect(summary.totalViews).toBe(350);
    expect(summary.likes).toBe(35);
    expect(summary.comments).toBe(6);
    expect(summary.shares).toBe(4);
    expect(summary.saves).toBe(5);
    // Cross-platform engagement: (total likes + total comments) / total views.
    expect(summary.engagement).toBeCloseTo(41 / 350);
  });

  it("returns one row per platform in TT / Shorts / IG order with badges, labels and engagement", () => {
    const clip = makeClip({
      id: "all-three",
      posted_at: "2026-12-15T08:00:00Z",
      tiktok: { views: 100, likes: 10, comments: 2, shares: 1, saves: 3 },
      youtube: { views: 50, likes: 5 },
      instagram: { views: 200, likes: 20, comments: 4, shares: 3 },
    });
    const rows = clipPlatformRows(clip.stats);
    expect(rows.map((row) => row.platform)).toEqual(["tiktok", "youtube", "instagram"]);
    expect(rows.map((row) => row.badge)).toEqual(["TT", "YT Shorts", "IG"]);
    expect(rows.map((row) => row.label)).toEqual(["TikTok", "YouTube Shorts", "Instagram"]);
    expect(PLATFORM_BADGE).toEqual({ tiktok: "TT", youtube: "YT Shorts", instagram: "IG" });
    expect(rows[0]).toMatchObject({ views: 100, likes: 10, comments: 2, shares: 1, saves: 3, hasData: true });
    expect(rows[0]?.engagement).toBeCloseTo(12 / 100);
    expect(rows[1]).toMatchObject({ views: 50, likes: 5, comments: null, shares: null, saves: null });
    expect(rows[1]?.engagement).toBeCloseTo(5 / 50);
    expect(rows[2]?.engagement).toBeCloseTo(24 / 200);
    // clipSummary.rows is the same per-platform breakdown.
    expect(clipSummary(clip.stats).rows).toEqual(rows);
  });

  it("keeps a missing platform as an all-null row that formats as a dash", () => {
    const clip = makeClip({
      id: "ig-only-numbers",
      posted_at: "2026-12-15T08:00:00Z",
      instagram: { views: 10, likes: 1 },
    });
    const summary = clipSummary(clip.stats);
    expect(summary.totalViews).toBe(10);
    for (const row of summary.rows.filter((entry) => entry.platform !== "instagram")) {
      expect(row.hasData).toBe(false);
      expect(row.views).toBeNull();
      expect(row.likes).toBeNull();
      expect(row.comments).toBeNull();
      expect(row.shares).toBeNull();
      expect(row.saves).toBeNull();
      expect(row.engagement).toBeNull();
      // The card renders each of these values with formatMetricValue -> "—".
      expect(formatMetricValue(row.views)).toBe("—");
      expect(formatMetricValue(row.likes)).toBe("—");
      expect(formatMetricValue(row.comments)).toBe("—");
      expect(formatMetricValue(row.shares)).toBe("—");
      expect(formatMetricValue(row.saves)).toBe("—");
    }
    expect(formatMetricValue(summary.rows[2]?.views)).toBe("10");
  });

  it("is all null (never a fake 0) when no platform reports anything", () => {
    const clip = makeClip({ id: "empty", posted_at: "2026-12-15T08:00:00Z" });
    const summary = clipSummary(clip.stats);
    expect(summary.totalViews).toBeNull();
    expect(summary.likes).toBeNull();
    expect(summary.comments).toBeNull();
    expect(summary.shares).toBeNull();
    expect(summary.saves).toBeNull();
    expect(summary.engagement).toBeNull();
    expect(summary.rows).toHaveLength(3);
    expect(summary.rows.every((row) => !row.hasData)).toBe(true);
  });
});

describe("formatMetricValue", () => {
  it("formats known values with grouping and missing values as a dash", () => {
    expect(formatMetricValue(1234)).toBe("1,234");
    expect(formatMetricValue(0)).toBe("0");
    expect(formatMetricValue(null)).toBe("—");
  });
});

describe("platformTotals", () => {
  it("sums per-platform totals over clips and the cross-platform headline totals", () => {
    const clips = [
      makeClip({
        id: "a",
        posted_at: "2026-12-15T08:00:00Z",
        tiktok: { views: 100, likes: 10, comments: 1 },
        instagram: { views: 50, likes: 5, comments: 2, shares: 1 },
      }),
      makeClip({
        id: "b",
        posted_at: "2026-12-15T09:00:00Z",
        youtube: { views: 70, likes: 7 },
        instagram: { views: 10, likes: 1, comments: 0, saves: 4 },
      }),
      // A clip with no numbers contributes nothing (and no fake zeros).
      makeClip({ id: "c", posted_at: "2026-12-15T10:00:00Z" }),
    ];
    const totals = platformTotals(clips);
    expect(totals.byPlatform.tiktok).toEqual({ views: 100, likes: 10, comments: 1, shares: null, saves: null });
    expect(totals.byPlatform.youtube).toEqual({ views: 70, likes: 7, comments: null, shares: null, saves: null });
    expect(totals.byPlatform.instagram).toEqual({ views: 60, likes: 6, comments: 2, shares: 1, saves: 4 });
    expect(totals.totalViews).toBe(230);
    expect(totals.likes).toBe(23);
    expect(totals.comments).toBe(3);
    expect(totals.shares).toBe(1);
    expect(totals.saves).toBe(4);
  });

  it("stays null everywhere for an empty clip list", () => {
    const totals = platformTotals([]);
    expect(totals.totalViews).toBeNull();
    expect(totals.likes).toBeNull();
    expect(totals.byPlatform.tiktok.views).toBeNull();
    expect(totals.byPlatform.youtube.views).toBeNull();
    expect(totals.byPlatform.instagram.views).toBeNull();
  });
});
