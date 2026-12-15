"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LIVE_RECONNECT_THRESHOLD,
  livePollStateAfterFailure,
  livePollStateAfterSuccess,
  liveStatusFor,
  nextPollDelayMs,
  POLL_INTERVAL_MS,
  type LiveFeed,
  type LivePollState,
  type LivePollStatus,
} from "./live";

export type LiveStatus = LivePollStatus;

export type LiveFeedState = {
  feed: LiveFeed | null;
  status: LiveStatus;
  /** Epoch ms of the last successful fetch, or null before the first one. */
  lastFetchedAt: number | null;
  /** Consecutive failed polls since the last success. */
  failures: number;
  /** Polls immediately (used by the load-error retry button). */
  retry: () => Promise<void>;
};

function isLiveFeed(value: unknown): value is LiveFeed {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Polls /api/live on mount and then every `intervalMs` (15s by default).
 * Polling pauses while the tab is hidden and resumes (with an immediate
 * fetch) when it becomes visible again.
 *
 * Failure hardening: the last good feed and its `lastFetchedAt` are never
 * cleared by a failed poll, so the numbers and their age stay on screen. The
 * first failure retries once after ~1.5s and the status stays "live"; only
 * LIVE_RECONNECT_THRESHOLD (3) consecutive failures switch it to
 * "reconnecting". A success resets the failure count at once. Scheduling is
 * a timeout chain (not a bare interval) so the quick retry can fire at 1.5s;
 * later failures back off exponentially via nextPollDelayMs.
 */
export function useLiveFeed(intervalMs: number = POLL_INTERVAL_MS): LiveFeedState {
  const [feed, setFeed] = useState<LiveFeed | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);
  const [failures, setFailures] = useState(0);
  const [hidden, setHidden] = useState(false);
  const pollStateRef = useRef<LivePollState>({ failures: 0, lastFetchedAt: null, hasFeed: false });
  const pollRef = useRef<(() => Promise<void>) | null>(null);

  const retry = useCallback(async () => {
    await pollRef.current?.();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;
    let timer: number | null = null;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = (delayMs: number) => {
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        void poll();
      }, delayMs);
    };

    const poll = async () => {
      clearTimer();
      if (document.visibilityState === "hidden") {
        setHidden(true);
        schedule(intervalMs);
        return;
      }
      setHidden(false);
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch("/api/live", {
          cache: "no-store",
          signal: current.signal,
        });
        const data: unknown = await response.json().catch(() => null);
        if (cancelled || current.signal.aborted) return;
        const nextFeed =
          typeof data === "object" && data !== null && "feed" in data
            ? (data as { feed: unknown }).feed
            : null;
        const ok =
          response.ok &&
          typeof data === "object" &&
          data !== null &&
          (data as { ok: unknown }).ok === true;
        if (!ok || !isLiveFeed(nextFeed)) throw new Error("live fetch failed");
        pollStateRef.current = livePollStateAfterSuccess(Date.now());
        setFailures(pollStateRef.current.failures);
        setFeed(nextFeed);
        setLastFetchedAt(pollStateRef.current.lastFetchedAt);
        schedule(intervalMs);
      } catch {
        if (cancelled || current.signal.aborted) return;
        // Keep the last good feed and lastFetchedAt untouched: only the
        // failure counter moves, so the age keeps counting from the last
        // success and the numbers never blank out.
        pollStateRef.current = livePollStateAfterFailure(pollStateRef.current);
        setFailures(pollStateRef.current.failures);
        schedule(nextPollDelayMs(pollStateRef.current.failures));
      }
    };

    pollRef.current = poll;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        setHidden(true);
        return;
      }
      setHidden(false);
      // Resume at once instead of waiting for the scheduled poll.
      void poll();
    };

    void poll();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      if (pollRef.current === poll) pollRef.current = null;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller?.abort();
    };
  }, [intervalMs]);

  const status: LiveStatus = liveStatusFor({ failures, hasFeed: feed !== null, hidden });

  return { feed, status, lastFetchedAt, failures, retry };
}

// Re-exported for callers that only need the threshold value.
export { LIVE_RECONNECT_THRESHOLD };
