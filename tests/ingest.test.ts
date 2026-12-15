import { describe, expect, it } from "vitest";
import { parseIngestBody } from "../lib/ingest";
import { bucharestToday } from "../lib/format";

describe("parseIngestBody funnel", () => {
  it("accepts a funnel-only body (existing keys untouched)", () => {
    const result = parseIngestBody({
      funnel: { users_total: 120, users_with_server: 34, servers_total: 41 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.body.funnel).toEqual({
        date: bucharestToday(),
        users_total: 120,
        users_with_server: 34,
        servers_total: 41,
      });
      expect(result.body.clips).toBeUndefined();
    }
  });

  it("accepts an explicit funnel date", () => {
    const result = parseIngestBody({
      funnel: { date: "2026-12-01", users_total: 100, users_with_server: 50, servers_total: 55 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.body.funnel?.date).toBe("2026-12-01");
  });

  it("rejects invalid funnels without touching other keys", () => {
    const invalid = [
      { funnel: { users_total: 10, users_with_server: 11, servers_total: 1 } },
      { funnel: { users_total: 10, servers_total: 1 } },
      { funnel: { users_total: -1, users_with_server: 0, servers_total: 0 } },
      { funnel: { date: "2026-02-30", users_total: 10, users_with_server: 1, servers_total: 1 } },
      { funnel: "daily please" },
    ];
    for (const body of invalid) {
      const result = parseIngestBody(body);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("funnel");
    }
  });

  it("combines funnel with clips stats in one body", () => {
    const result = parseIngestBody({
      clips: [{ id: "c1", stats: [{ platform: "tiktok", views: 10 }] }],
      funnel: { users_total: 10, users_with_server: 5, servers_total: 6 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.body.clips).toHaveLength(1);
      expect(result.body.funnel?.users_total).toBe(10);
    }
  });
});

describe("parseIngestBody existing contract (regressions)", () => {
  it("rejects non-object and empty bodies", () => {
    expect(parseIngestBody(null).ok).toBe(false);
    expect(parseIngestBody("[]").ok).toBe(false);
    const empty = parseIngestBody({});
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain("nothing to ingest");
  });

  it("parses clips with per-channel stats and platform aliases", () => {
    const result = parseIngestBody({
      clips: [
        {
          id: "clip_1",
          platform: "tt",
          hook: "hook",
          posted_at: "2026-12-14T10:22:00+02:00",
          stats: [
            { platform: "shorts", views: 1000, likes: 12 },
            { platform: "ig", views: null },
          ],
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const clip = result.body.clips?.[0];
      expect(clip?.platform).toBe("tiktok");
      expect(clip?.stats?.[0]).toEqual({ platform: "youtube", views: 1000, likes: 12 });
      expect(clip?.stats?.[1]).toEqual({ platform: "instagram", views: null });
    }
  });

  it("rejects a clip stat without any metric or with a bad platform", () => {
    expect(parseIngestBody({ clips: [{ id: "x", stats: [{ platform: "tiktok" }] }] }).ok).toBe(false);
    expect(
      parseIngestBody({ clips: [{ id: "x", stats: [{ platform: "myspace", views: 1 }] }] }).ok,
    ).toBe(false);
    expect(parseIngestBody({ clips: [{ stats: [] }] }).ok).toBe(false); // missing id
  });

  it("keeps legacy views_tt / views_shorts / views_ig working", () => {
    const result = parseIngestBody({
      clips: [{ id: "legacy", views_tt: 320, views_shorts: null, views_ig: 55 }],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const clip = result.body.clips?.[0];
      expect(clip?.views_tt).toBe(320);
      expect(clip?.views_shorts).toBeNull();
      expect(clip?.views_ig).toBe(55);
    }
  });

  it("parses accounts, summary, reply and brand stats as before", () => {
    const result = parseIngestBody({
      accounts: [{ platform: "instagram", followers: 7, total_views: 7353 }],
      summary: { text: "good day" },
      reply: { text: "done" },
      stats: { users: 412 },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.body.accounts?.[0]).toEqual({
        platform: "instagram",
        followers: 7,
        total_views: 7353,
      });
      expect(result.body.summary).toEqual({ text: "good day" }); // date defaulted by the store
      expect(result.body.reply).toEqual({ thread_id: "main", text: "done" });
      expect(result.body.stats?.users).toBe(412);
      expect(result.body.stats?.servers).toBeUndefined();
    }
  });

  it("rejects an empty summary and a stat-less brand stats object", () => {
    expect(parseIngestBody({ summary: { text: "  " } }).ok).toBe(false);
    expect(parseIngestBody({ stats: {} }).ok).toBe(false);
    expect(parseIngestBody({ reply: {} }).ok).toBe(false);
  });
});
