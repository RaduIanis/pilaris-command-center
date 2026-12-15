import { describe, expect, it } from "vitest";
import {
  backoffDelayMs,
  fetchLiveFeedPayload,
  LIVE_FETCH_MAX_ATTEMPTS,
  LIVE_FETCH_TIMEOUT_MS,
  LIVE_FIRST_FAILURE_RETRY_MS,
  LIVE_RECONNECT_THRESHOLD,
  liveBadgeLabel,
  liveInstagramAccount,
  livePlatformSums,
  livePollStateAfterFailure,
  livePollStateAfterSuccess,
  liveStatusFor,
  liveUpdatedAt,
  nextPollDelayMs,
  parseLiveFeed,
  POLL_INTERVAL_MS,
  type LiveFeed,
} from "../lib/live";
import { engagementTotals, livePlatforms, mergeChannel, mergeChannels, totalViewsOf } from "../lib/liveMerge";
import type { ChannelTotals } from "../lib/overview";
import { makeClip } from "./helpers";
import { buildOverview } from "../lib/overview";
import type { AccountStatsMap } from "../lib/store";

const NOW = "2026-12-15T12:00:00Z";

/** Trimmed copy of the real https://stats.sneaky.cv/live.json shape (2026-12-15). */
const REALISH_PAYLOAD = {
  updated_at: "2026-12-15T12:37:32Z",
  instagram: {
    updated_at: "2026-12-15T12:37:28.310592Z",
    followers: 7,
    media_count: 11,
    total_views: 7353,
    total_likes: 97,
    items: [
      { code: "Dg940n1MHeY", taken_at: "2026-12-15T11:09:46+00:00", views: 433, likes: 9, comments: 0, caption: "before school" },
      { code: "Dg7UcHdM_nX", taken_at: "2026-12-14T11:13:22+00:00", views: 1966, likes: 29, comments: 4, caption: "zero queue" },
      { code: "Dg5mp35y8JN", taken_at: "2026-12-13T19:14:09+00:00", views: 1253, likes: 19, comments: 0, caption: "bus" },
    ],
  },
  youtube: {
    updated_at: "2026-12-15T12:37:32Z",
    items: [
      { id: "F7JQUyAXVxQ", views: 1238, title: "your server died at 2 am?", likes: 11 },
      { id: "I6t45JsM7k0", views: 1147, title: "aternos puts you in a queue", likes: 14 },
    ],
  },
  tiktok: {
    updated_at: "2026-12-15T12:36:46Z",
    items: [
      { dur: "00:08", title: "before school", date: "Dec 15, 1:11 PM", views: 78, likes: 1, comments: 0 },
      { dur: "00:08", title: "after school", date: "Dec 15, 10:20 AM", views: 222, likes: 1, comments: 0 },
    ],
  },
};

function dbChannel(partial: Partial<ChannelTotals> & { platform: ChannelTotals["platform"] }): ChannelTotals {
  return {
    views: null,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    followers: null,
    account_views: null,
    account_likes: null,
    hasData: false,
    ...partial,
  };
}

describe("parseLiveFeed", () => {
  it("parses the real feed shape", () => {
    const feed = parseLiveFeed(REALISH_PAYLOAD);
    expect(feed.updated_at).toBe("2026-12-15T12:37:32Z");
    expect(feed.instagram?.followers).toBe(7);
    expect(feed.instagram?.total_views).toBe(7353);
    expect(feed.instagram?.items).toHaveLength(3);
    expect(feed.instagram?.items[0]?.code).toBe("Dg940n1MHeY");
    expect(feed.instagram?.items[0]?.taken_at).toBe("2026-12-15T11:09:46+00:00");
    expect(feed.youtube?.items[0]?.id).toBe("F7JQUyAXVxQ");
    expect(feed.tiktok?.items[0]?.date).toBe("Dec 15, 1:11 PM");
    expect(feed.tiktok?.items[0]?.views).toBe(78);
  });

  it("returns an all-null feed for non-object payloads instead of throwing", () => {
    for (const bad of [null, undefined, 42, "nope", [1, 2, 3]]) {
      const feed = parseLiveFeed(bad);
      expect(feed).toEqual({ updated_at: null, instagram: null, youtube: null, tiktok: null });
    }
  });

  it("tolerates missing sections and fields without inventing numbers", () => {
    const feed = parseLiveFeed({
      instagram: { followers: 3 },
      youtube: { items: [{ id: "x" }, null, "junk"] },
      tiktok: "not an object",
    });
    expect(feed.instagram?.followers).toBe(3);
    expect(feed.instagram?.total_views).toBeNull();
    expect(feed.instagram?.items).toEqual([]);
    expect(feed.youtube?.items).toHaveLength(1);
    expect(feed.youtube?.items[0]?.views).toBeNull();
    expect(feed.tiktok).toBeNull();
  });

  it("drops negative and non-finite metrics to no-data", () => {
    const feed = parseLiveFeed({
      instagram: {
        followers: -5,
        total_views: Number.POSITIVE_INFINITY,
        items: [{ views: -10, likes: "12" }],
      },
    });
    expect(feed.instagram?.followers).toBeNull();
    expect(feed.instagram?.total_views).toBeNull();
    expect(feed.instagram?.items[0]?.views).toBeNull();
    expect(feed.instagram?.items[0]?.likes).toBe(12);
  });
});

describe("livePlatformSums", () => {
  const feed = parseLiveFeed(REALISH_PAYLOAD);

  it("sums items per platform, keeping unknown metrics null", () => {
    expect(livePlatformSums(feed, "instagram")).toEqual({
      views: 433 + 1966 + 1253,
      likes: 9 + 29 + 19,
      comments: 4,
      items: 3,
    });
    expect(livePlatformSums(feed, "youtube")).toEqual({
      views: 1238 + 1147,
      likes: 25,
      comments: null, // feed reports no YouTube comments
      items: 2,
    });
    expect(livePlatformSums(feed, "tiktok")).toEqual({ views: 300, likes: 2, comments: 0, items: 2 });
  });

  it("is all nulls without a feed or without items", () => {
    expect(livePlatformSums(null, "tiktok")).toEqual({ views: null, likes: null, comments: null, items: 0 });
    const empty = parseLiveFeed({ tiktok: { items: [] } });
    expect(livePlatformSums(empty, "tiktok").views).toBeNull();
  });

  it("reads Instagram account fields and freshness with fallbacks", () => {
    expect(liveInstagramAccount(feed)).toEqual({ followers: 7, total_views: 7353, total_likes: 97 });
    expect(liveInstagramAccount(null)).toEqual({ followers: null, total_views: null, total_likes: null });
    expect(liveUpdatedAt(feed, "tiktok")).toBe("2026-12-15T12:36:46Z");
    expect(liveUpdatedAt(feed)).toBe("2026-12-15T12:37:32Z");
    expect(liveUpdatedAt(parseLiveFeed({ tiktok: {} }), "tiktok")).toBeNull();
    expect(liveUpdatedAt(null, "youtube")).toBeNull();
  });
});

describe("live merge precedence", () => {
  const feed = parseLiveFeed(REALISH_PAYLOAD);

  it("returns the saved channel untouched without a feed", () => {
    const saved = dbChannel({ platform: "tiktok", views: 111 });
    expect(mergeChannel(saved, null)).toBe(saved);
  });

  it("live item sums override saved views/likes/comments per channel", () => {
    const saved = dbChannel({ platform: "tiktok", views: 90, likes: 9, comments: 9, shares: 3, saves: 2 });
    const merged = mergeChannel(saved, feed);
    expect(merged.views).toBe(300);
    expect(merged.likes).toBe(2);
    expect(merged.comments).toBe(0);
    expect(merged.shares).toBe(3); // feed reports no shares: saved stands
    expect(merged.saves).toBe(2);
  });

  it("falls back per field when the feed is silent on a metric", () => {
    const noComments: LiveFeed = {
      updated_at: null,
      instagram: null,
      youtube: null,
      tiktok: { updated_at: null, items: [{ title: null, date: null, dur: null, views: 5, likes: null, comments: null }] },
    };
    const saved = dbChannel({ platform: "tiktok", views: 1, likes: 7, comments: 8 });
    const merged = mergeChannel(saved, noComments);
    expect(merged.views).toBe(5);
    expect(merged.likes).toBe(7);
    expect(merged.comments).toBe(8);
  });

  it("gives Instagram account totals precedence over its item sums and saved followers", () => {
    const saved = dbChannel({
      platform: "instagram",
      views: 10,
      likes: 1,
      followers: 3,
      account_views: 20,
      account_likes: 2,
    });
    const merged = mergeChannel(saved, feed);
    // Account total_views (7353) beats the listed-items sum (3652) and the saved value.
    expect(merged.views).toBe(7353);
    expect(merged.likes).toBe(97);
    expect(merged.followers).toBe(7);
    expect(merged.account_views).toBe(7353);
    expect(merged.account_likes).toBe(97);
    // Instagram comments have no account field: item sum wins.
    expect(merged.comments).toBe(4);
  });

  it("keeps TikTok/YouTube followers from saved data (feed has none)", () => {
    const saved = dbChannel({ platform: "youtube", followers: 42, views: 1 });
    const merged = mergeChannel(saved, feed);
    expect(merged.followers).toBe(42);
    expect(merged.views).toBe(2385);
  });

  it("totals merged channels, with shares/saves still from saved data", () => {
    const channels = [
      mergeChannel(dbChannel({ platform: "tiktok", views: 1, likes: 1, shares: 5 }), feed),
      mergeChannel(dbChannel({ platform: "youtube", views: 1 }), feed),
      mergeChannel(dbChannel({ platform: "instagram", views: 1 }), feed),
    ];
    expect(totalViewsOf(channels)).toEqual({ totalViews: 300 + 2385 + 7353, hasViews: true });
    // likes 2+25+97; comments: TikTok 0 + Instagram 4 (YouTube reports none); shares saved only.
    expect(engagementTotals(channels)).toEqual({ likes: 124, comments: 4, shares: 5, saves: null });
  });

  it("reports no views when every channel is empty, live or saved", () => {
    const channels = mergeChannels(
      [dbChannel({ platform: "tiktok" }), dbChannel({ platform: "youtube" }), dbChannel({ platform: "instagram" })],
      parseLiveFeed({}),
    );
    expect(totalViewsOf(channels)).toEqual({ totalViews: 0, hasViews: false });
    expect(engagementTotals(channels).likes).toBeNull();
  });

  it("marks platforms that contributed live numbers", () => {
    const live = livePlatforms(feed);
    expect(live.has("tiktok")).toBe(true);
    expect(live.has("youtube")).toBe(true);
    expect(live.has("instagram")).toBe(true);
    expect(livePlatforms(null).size).toBe(0);
    expect(livePlatforms(parseLiveFeed({})).size).toBe(0);
  });

  it("merges over a real buildOverview result without rewriting history channels", () => {
    const clips = [
      makeClip({
        id: "db1",
        posted_at: "2026-12-14T10:00:00Z",
        tiktok: { views: 320 },
        youtube: { views: null },
      }),
    ];
    const accounts: AccountStatsMap = { tiktok: null, youtube: null, instagram: null };
    const overview = buildOverview(clips, [], [], { users: 60, servers: 17, updated_at: NOW }, accounts, false);
    const merged = mergeChannels(overview.channels, feed);
    const tiktok = merged.find((c) => c.platform === "tiktok");
    expect(tiktok?.views).toBe(300); // live sum replaces the saved 320 on the overview only
    expect(overview.channels.find((c) => c.platform === "tiktok")?.views).toBe(320); // history intact
  });
});

describe("live fetch retry (server)", () => {
  const url = "https://example.invalid/live.json";

  function abortError(): Error {
    const error = new Error("aborted");
    error.name = "AbortError";
    return error;
  }

  function fakeFetch(steps: Array<() => Promise<unknown>>): { fetchFn: typeof fetch; calls: () => number } {
    let calls = 0;
    const fetchFn = (async () => {
      const step = steps[Math.min(calls, steps.length - 1)];
      calls += 1;
      return step();
    }) as unknown as typeof fetch;
    return { fetchFn, calls: () => calls };
  }

  const okResponse = (payload: unknown) =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload) });

  it("uses a 10s timeout and at most 2 attempts", () => {
    expect(LIVE_FETCH_TIMEOUT_MS).toBe(10_000);
    expect(LIVE_FETCH_MAX_ATTEMPTS).toBe(2);
  });

  it("returns the payload on the first success without retrying", async () => {
    const { fetchFn, calls } = fakeFetch([() => okResponse({ updated_at: "x" })]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: true, payload: { updated_at: "x" } });
    expect(calls()).toBe(1);
  });

  it("retries once after a timeout and then succeeds", async () => {
    const { fetchFn, calls } = fakeFetch([
      () => Promise.reject(abortError()),
      () => okResponse({ updated_at: "y" }),
    ]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: true, payload: { updated_at: "y" } });
    expect(calls()).toBe(2);
  });

  it("retries once after a network error and then succeeds", async () => {
    const { fetchFn, calls } = fakeFetch([
      () => Promise.reject(new TypeError("fetch failed")),
      () => okResponse({ updated_at: "z" }),
    ]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result.ok).toBe(true);
    expect(calls()).toBe(2);
  });

  it("fails cleanly after two timeouts, without a third attempt", async () => {
    const { fetchFn, calls } = fakeFetch([() => Promise.reject(abortError())]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: false, error: "live source timed out", timedOut: true });
    expect(calls()).toBe(2);
  });

  it("fails cleanly after two network errors", async () => {
    const { fetchFn, calls } = fakeFetch([() => Promise.reject(new TypeError("fetch failed"))]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: false, error: "live source unavailable", timedOut: false });
    expect(calls()).toBe(2);
  });

  it("does not retry a non-200 upstream answer", async () => {
    const { fetchFn, calls } = fakeFetch([
      () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }),
    ]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: false, error: "live source returned 503", timedOut: false });
    expect(calls()).toBe(1);
  });

  it("does not retry invalid JSON", async () => {
    const { fetchFn, calls } = fakeFetch([
      () =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.reject(new SyntaxError("bad json")),
        }),
    ]);
    const result = await fetchLiveFeedPayload(url, fetchFn, 1_000);
    expect(result).toEqual({ ok: false, error: "live source returned invalid JSON", timedOut: false });
    expect(calls()).toBe(1);
  });
});

describe("live poll status threshold and recovery", () => {
  const t0 = 1_800_000_000_000;

  it("needs 3 consecutive failures before showing reconnecting", () => {
    expect(LIVE_RECONNECT_THRESHOLD).toBe(3);
    expect(liveStatusFor({ failures: 0, hasFeed: true })).toBe("live");
    expect(liveStatusFor({ failures: 1, hasFeed: true })).toBe("live");
    expect(liveStatusFor({ failures: 2, hasFeed: true })).toBe("live");
    expect(liveStatusFor({ failures: 3, hasFeed: true })).toBe("reconnecting");
    expect(liveStatusFor({ failures: 9, hasFeed: true })).toBe("reconnecting");
  });

  it("stays loading (not reconnecting) below the threshold before the first success", () => {
    expect(liveStatusFor({ failures: 0, hasFeed: false })).toBe("loading");
    expect(liveStatusFor({ failures: 1, hasFeed: false })).toBe("loading");
    expect(liveStatusFor({ failures: 2, hasFeed: false })).toBe("loading");
    expect(liveStatusFor({ failures: 3, hasFeed: false })).toBe("reconnecting");
  });

  it("hidden tabs are paused regardless of the failure count", () => {
    expect(liveStatusFor({ failures: 0, hasFeed: true, hidden: true })).toBe("paused");
    expect(liveStatusFor({ failures: 5, hasFeed: true, hidden: true })).toBe("paused");
  });

  it("a success resets the failure counter and the status goes straight back to live", () => {
    let state = livePollStateAfterSuccess(t0);
    state = livePollStateAfterFailure(state);
    state = livePollStateAfterFailure(state);
    state = livePollStateAfterFailure(state);
    expect(state.failures).toBe(3);
    expect(liveStatusFor(state)).toBe("reconnecting");

    const recovered = livePollStateAfterSuccess(t0 + 45_000);
    expect(recovered.failures).toBe(0);
    expect(liveStatusFor(recovered)).toBe("live");
    expect(liveBadgeLabel("live", recovered.lastFetchedAt, t0 + 47_000)).toBe("live · updated 2s ago");
  });

  it("ages the badge from the last success, never resetting on failures", () => {
    let state = livePollStateAfterSuccess(t0);
    state = livePollStateAfterFailure(state);
    expect(state.lastFetchedAt).toBe(t0);
    state = livePollStateAfterFailure(state);
    state = livePollStateAfterFailure(state);

    // 11s after the last success the badge still counts from that success.
    expect(liveBadgeLabel(liveStatusFor(state), state.lastFetchedAt, t0 + 11_000)).toBe(
      "reconnecting · updated 11s ago",
    );
    // And it keeps growing while polls keep failing — never back to 0s.
    expect(liveBadgeLabel("reconnecting", state.lastFetchedAt, t0 + 62_000)).toBe(
      "reconnecting · updated 1m ago",
    );
    expect(liveBadgeLabel("live", state.lastFetchedAt, t0 + 4_000)).toBe("live · updated 4s ago");
  });

  it("falls back to plain labels before any successful fetch", () => {
    expect(liveBadgeLabel("loading", null, t0)).toBe("live · connecting");
    expect(liveBadgeLabel("live", null, t0)).toBe("live");
    expect(liveBadgeLabel("reconnecting", null, t0)).toBe("reconnecting");
    expect(liveBadgeLabel("paused", t0, t0 + 5_000)).toBe("live paused");
  });
});

describe("nextPollDelayMs", () => {
  it("retries the first failure once after ~1.5s", () => {
    expect(LIVE_FIRST_FAILURE_RETRY_MS).toBe(1_500);
    expect(nextPollDelayMs(1)).toBe(1_500);
  });

  it("uses the normal cadence with no failures, then exponential backoff", () => {
    expect(nextPollDelayMs(0)).toBe(15_000);
    expect(nextPollDelayMs(2)).toBe(10_000);
    expect(nextPollDelayMs(3)).toBe(20_000);
    expect(nextPollDelayMs(4)).toBe(40_000);
    expect(nextPollDelayMs(8)).toBe(60_000);
  });
});

describe("backoffDelayMs", () => {
  it("uses the normal 15s cadence with no failures", () => {
    expect(POLL_INTERVAL_MS).toBe(15_000);
    expect(backoffDelayMs(0)).toBe(15_000);
    expect(backoffDelayMs(-3)).toBe(15_000);
  });

  it("backs off exponentially and caps at 60s", () => {
    expect(backoffDelayMs(1)).toBe(5_000);
    expect(backoffDelayMs(2)).toBe(10_000);
    expect(backoffDelayMs(3)).toBe(20_000);
    expect(backoffDelayMs(4)).toBe(40_000);
    expect(backoffDelayMs(5)).toBe(60_000);
    expect(backoffDelayMs(30)).toBe(60_000);
  });
});
