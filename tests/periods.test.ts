import { describe, expect, it } from "vitest";
import {
  addDays,
  aggregateAllPeriods,
  aggregatePeriod,
  bucketKey,
  bucketKeys,
  bucketLabel,
  bucketLabelLong,
  bucharestDay,
  mondayOf,
  summarizeBuckets,
} from "../lib/periods";
import { makeClip } from "./helpers";

// 2026-12-15T12:00Z is Tuesday 14:00 in Bucharest (EET, UTC+2).
const NOW = new Date("2026-12-15T12:00:00Z");

describe("bucharestDay", () => {
  it("uses Bucharest calendar days in winter (UTC+2)", () => {
    expect(bucharestDay("2026-12-14T22:30:00Z")).toBe("2026-12-15"); // 00:30 next day local
    expect(bucharestDay("2026-12-14T21:30:00Z")).toBe("2026-12-14"); // 23:30 same day local
  });

  it("uses Bucharest calendar days in summer (EEST, UTC+3)", () => {
    expect(bucharestDay("2026-07-01T21:30:00Z")).toBe("2026-07-02");
    expect(bucharestDay("2026-07-01T20:30:00Z")).toBe("2026-07-01");
  });
});

describe("day arithmetic", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-15", -13)).toBe("2026-12-02");
  });

  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to previous week
    expect(mondayOf("2026-12-14")).toBe("2026-12-14"); // Monday is its own Monday
    expect(mondayOf("2026-12-15")).toBe("2026-12-14");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28"); // Friday over year boundary
  });
});

describe("bucketKey", () => {
  it("buckets days by Bucharest date", () => {
    expect(bucketKey("2026-12-14T22:30:00Z", "day")).toBe("2026-12-15");
  });

  it("buckets weeks Monday to Sunday", () => {
    expect(bucketKey("2026-12-13T10:00:00Z", "week")).toBe("2026-12-07"); // Sunday noon local
    expect(bucketKey("2026-12-13T22:30:00Z", "week")).toBe("2026-12-14"); // Monday 00:30 local
    expect(bucketKey("2027-01-01T12:00:00Z", "week")).toBe("2026-12-28");
  });

  it("buckets months by Bucharest month", () => {
    expect(bucketKey("2026-11-30T23:00:00Z", "month")).toBe("2026-12"); // Dec 1 01:00 local
    expect(bucketKey("2026-12-31T22:30:00Z", "month")).toBe("2027-01"); // Jan 1 00:30 local
  });
});

describe("bucketKeys windows", () => {
  it("day window is the last 14 days including today", () => {
    const keys = bucketKeys("day", NOW);
    expect(keys).toHaveLength(14);
    expect(keys[0]).toBe("2026-12-02");
    expect(keys[keys.length - 1]).toBe("2026-12-15");
  });

  it("week window is the last 8 Monday-start weeks including this week", () => {
    const keys = bucketKeys("week", NOW);
    expect(keys).toHaveLength(8);
    expect(keys[0]).toBe("2026-10-26");
    expect(keys[keys.length - 1]).toBe("2026-12-14");
  });

  it("month window is the last 6 months including this month", () => {
    const keys = bucketKeys("month", NOW);
    expect(keys).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });

  it("rolls over at the Bucharest week boundary", () => {
    // Monday 01:00 Bucharest on Dec 14.
    const keys = bucketKeys("week", new Date("2026-12-13T23:00:00Z"));
    expect(keys[keys.length - 1]).toBe("2026-12-14");
  });
});

describe("bucket labels", () => {
  it("formats short and long labels", () => {
    expect(bucketLabel("2026-12-15", "day")).toBe("15 Dec");
    expect(bucketLabel("2026-12-14", "week")).toBe("14 Dec");
    expect(bucketLabel("2026-12", "month")).toBe("Dec 2026");
    expect(bucketLabelLong("2026-12-15", "day")).toBe("15 December 2026");
    expect(bucketLabelLong("2026-12-14", "week")).toBe("Week of 14 December 2026");
    expect(bucketLabelLong("2026-12", "month")).toBe("Dec 2026");
  });
});

describe("aggregatePeriod (day)", () => {
  const clips = [
    makeClip({
      id: "c1",
      posted_at: "2026-12-15T08:00:00Z",
      hook: "first",
      tiktok: { views: 100, likes: 10, comments: 2 },
      youtube: { views: 50 },
    }),
    makeClip({
      id: "c2",
      posted_at: "2026-12-15T20:00:00Z",
      hook: "second",
      tiktok: { views: 300, likes: 30 },
    }),
    // 00:30 Bucharest on Dec 15, so it lands in the Dec 15 day bucket.
    makeClip({
      id: "c3",
      posted_at: "2026-12-14T22:30:00Z",
      hook: "after midnight",
      tiktok: { views: 7 },
    }),
    // Posted but no numbers at all.
    makeClip({ id: "c4", posted_at: "2026-12-10T10:00:00Z", hook: "silent" }),
    // Outside the 14-day window.
    makeClip({
      id: "c5",
      posted_at: "2026-11-01T10:00:00Z",
      hook: "too old",
      tiktok: { views: 99999 },
    }),
  ];

  const days = aggregatePeriod(clips, "day", NOW);
  const byKey = new Map(days.map((bucket) => [bucket.key, bucket]));

  it("sums views, likes and comments per bucket with nulls staying null", () => {
    const dec15 = byKey.get("2026-12-15");
    expect(dec15?.clipsPosted).toBe(3);
    expect(dec15?.viewsByPlatform).toEqual({ tiktok: 407, youtube: 50, instagram: null });
    expect(dec15?.totalViews).toBe(457);
    expect(dec15?.likes).toBe(40);
    expect(dec15?.comments).toBe(2);
  });

  it("computes average views per clip and the best clip of the bucket", () => {
    const dec15 = byKey.get("2026-12-15");
    expect(dec15?.clipsWithViews).toBe(3);
    expect(dec15?.avgViewsPerClip).toBe(152.3); // 457 / 3, one decimal
    expect(dec15?.bestClip?.id).toBe("c2");
    expect(dec15?.bestClip?.views).toBe(300);
  });

  it("counts posted clips without inventing metric zeroes", () => {
    const dec10 = byKey.get("2026-12-10");
    expect(dec10?.clipsPosted).toBe(1);
    expect(dec10?.clipsWithViews).toBe(0);
    expect(dec10?.totalViews).toBeNull();
    expect(dec10?.likes).toBeNull();
    expect(dec10?.comments).toBeNull();
    expect(dec10?.avgViewsPerClip).toBeNull();
    expect(dec10?.bestClip).toBeNull();
  });

  it("keeps empty buckets in the window with honest gaps", () => {
    const dec09 = byKey.get("2026-12-09");
    expect(dec09?.clipsPosted).toBe(0);
    expect(dec09?.totalViews).toBeNull();
    expect(days).toHaveLength(14);
    expect(days[0]?.key).toBe("2026-12-02");
  });

  it("ignores clips outside the window", () => {
    const total = days.reduce((sum, bucket) => sum + bucket.clipsPosted, 0);
    expect(total).toBe(4); // c5 excluded
  });

  it("breaks best-clip ties by earliest post, then id", () => {
    const tied = [
      makeClip({ id: "b", posted_at: "2026-12-15T09:00:00Z", tiktok: { views: 10 } }),
      makeClip({ id: "a", posted_at: "2026-12-15T09:00:00Z", tiktok: { views: 10 } }),
      makeClip({ id: "c", posted_at: "2026-12-15T08:00:00Z", tiktok: { views: 10 } }),
    ];
    const [bucket] = aggregatePeriod(tied, "day", NOW).filter((b) => b.key === "2026-12-15");
    expect(bucket?.bestClip?.id).toBe("c"); // earliest post wins the tie

    const sameTime = aggregatePeriod(tied.slice(0, 2), "day", NOW).find(
      (b) => b.key === "2026-12-15",
    );
    expect(sameTime?.bestClip?.id).toBe("a"); // same time: smallest id wins
  });
});

describe("aggregatePeriod (week and month)", () => {
  it("groups Sunday and Monday into different weeks", () => {
    const clips = [
      makeClip({ id: "sun", posted_at: "2026-12-13T10:00:00Z", tiktok: { views: 5 } }),
      makeClip({ id: "mon", posted_at: "2026-12-14T10:00:00Z", tiktok: { views: 6 } }),
    ];
    const weeks = aggregatePeriod(clips, "week", NOW);
    expect(weeks.find((b) => b.key === "2026-12-07")?.totalViews).toBe(5);
    expect(weeks.find((b) => b.key === "2026-12-14")?.totalViews).toBe(6);
    expect(weeks).toHaveLength(8);
  });

  it("groups by month and averages only over clips with views", () => {
    const clips = [
      makeClip({ id: "nov1", posted_at: "2026-11-05T10:00:00Z", tiktok: { views: 90 } }),
      makeClip({ id: "nov2", posted_at: "2026-11-20T10:00:00Z", tiktok: { views: 30 } }),
      makeClip({ id: "nov3", posted_at: "2026-11-21T10:00:00Z" }), // no numbers
    ];
    const months = aggregatePeriod(clips, "month", NOW);
    const november = months.find((b) => b.key === "2026-11");
    expect(november?.clipsPosted).toBe(3);
    expect(november?.clipsWithViews).toBe(2);
    expect(november?.avgViewsPerClip).toBe(60); // 120 / 2, not / 3
    expect(months).toHaveLength(6);
  });
});

describe("summarizeBuckets", () => {
  it("totals a window without inventing zeroes for unseen platforms", () => {
    const clips = [
      makeClip({
        id: "x1",
        posted_at: "2026-12-15T08:00:00Z",
        hook: "winner",
        tiktok: { views: 100, likes: 4, comments: 1 },
        youtube: { views: 20 },
      }),
      makeClip({
        id: "x2",
        posted_at: "2026-12-13T08:00:00Z",
        hook: "runner up",
        tiktok: { views: 40, likes: 2 },
      }),
    ];
    const summary = summarizeBuckets(aggregatePeriod(clips, "day", NOW));
    expect(summary.totalViews).toBe(160);
    expect(summary.viewsByPlatform).toEqual({ tiktok: 140, youtube: 20, instagram: null });
    expect(summary.likes).toBe(6);
    expect(summary.comments).toBe(1);
    expect(summary.clipsPosted).toBe(2);
    expect(summary.avgViewsPerClip).toBe(80);
    expect(summary.bestClip?.id).toBe("x1");
  });

  it("is all nulls for an empty window", () => {
    const summary = summarizeBuckets(aggregatePeriod([], "week", NOW));
    expect(summary.totalViews).toBeNull();
    expect(summary.likes).toBeNull();
    expect(summary.comments).toBeNull();
    expect(summary.clipsPosted).toBe(0);
    expect(summary.avgViewsPerClip).toBeNull();
    expect(summary.bestClip).toBeNull();
  });
});

describe("aggregateAllPeriods", () => {
  it("returns all three windows for the same clips", () => {
    const all = aggregateAllPeriods(
      [makeClip({ id: "a", posted_at: "2026-12-15T08:00:00Z", tiktok: { views: 3 } })],
      NOW,
    );
    expect(all.day).toHaveLength(14);
    expect(all.week).toHaveLength(8);
    expect(all.month).toHaveLength(6);
    expect(all.day[13]?.totalViews).toBe(3);
    expect(all.week[7]?.totalViews).toBe(3);
    expect(all.month[5]?.totalViews).toBe(3);
  });
});
