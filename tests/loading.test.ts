import { describe, expect, it } from "vitest";
import { dashboardLoadState } from "../lib/loading";
import { LIVE_RECONNECT_THRESHOLD } from "../lib/live";

describe("dashboardLoadState (skeleton gating)", () => {
  it("stays loading before the first successful fetch, through the early retries", () => {
    expect(dashboardLoadState({ hasFeed: false, failures: 0 })).toBe("loading");
    expect(dashboardLoadState({ hasFeed: false, failures: 1 })).toBe("loading");
    expect(dashboardLoadState({ hasFeed: false, failures: 2 })).toBe("loading");
    expect(dashboardLoadState({ hasFeed: false, failures: 0, lastFetchedAt: null })).toBe("loading");
  });

  it("becomes ready as soon as a feed has landed, even if later polls fail", () => {
    expect(dashboardLoadState({ hasFeed: true, failures: 0 })).toBe("ready");
    // Later outages keep the last real numbers (reconnecting badge), never
    // fall back to skeletons or an error panel.
    expect(dashboardLoadState({ hasFeed: true, failures: LIVE_RECONNECT_THRESHOLD })).toBe("ready");
    expect(dashboardLoadState({ hasFeed: true, failures: 9 })).toBe("ready");
    expect(dashboardLoadState({ hasFeed: false, failures: 5, lastFetchedAt: 1_800_000_000_000 })).toBe(
      "ready",
    );
  });

  it("is an error only when no fetch ever succeeded and failures reach the threshold", () => {
    expect(dashboardLoadState({ hasFeed: false, failures: LIVE_RECONNECT_THRESHOLD })).toBe("error");
    expect(dashboardLoadState({ hasFeed: false, failures: LIVE_RECONNECT_THRESHOLD + 4 })).toBe("error");
    expect(dashboardLoadState({ hasFeed: false, failures: LIVE_RECONNECT_THRESHOLD - 1 })).toBe("loading");
  });

  it("ignores nonsense failure counts instead of erroring on mount", () => {
    expect(dashboardLoadState({ hasFeed: false, failures: Number.NaN })).toBe("loading");
    expect(dashboardLoadState({ hasFeed: false, failures: -3 })).toBe("loading");
  });
});
