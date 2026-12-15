"use client";

import { useEffect, useRef, useState } from "react";
import { backoffDelayMs, POLL_INTERVAL_MS, type LiveFeed } from "./live";

export type LiveStatus = "loading" | "live" | "paused" | "reconnecting";

export type LiveFeedState = {
  feed: LiveFeed | null;
  status: LiveStatus;
  /** Epoch ms of the last successful fetch, or null before the first one. */
  lastFetchedAt: number | null;
  /** Consecutive failed polls since the last success. */
  failures: number;
};

function isLiveFeed(value: unknown): value is LiveFeed {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Polls /api/live on mount and then every `intervalMs` (15s by default) with
 * setInterval. Polling pauses while the tab is hidden and resumes (with an
 * immediate fetch) when it becomes visible again. Failures switch the status
 * to "reconnecting" and back off exponentially; ticks are skipped until the
 * backoff window has passed. The last good feed is kept through failures.
 */
export function useLiveFeed(intervalMs: number = POLL_INTERVAL_MS): LiveFeedState {
  const [feed, setFeed] = useState<LiveFeed | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);
  const [failures, setFailures] = useState(0);
  const [hidden, setHidden] = useState(false);
  const failuresRef = useRef(0);
  const nextRetryAtRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;

    const poll = async () => {
      if (document.visibilityState === "hidden") {
        setHidden(true);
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
        if (cancelled) return;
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
        failuresRef.current = 0;
        nextRetryAtRef.current = 0;
        setFailures(0);
        setFeed(nextFeed);
        setLastFetchedAt(Date.now());
      } catch {
        if (cancelled) return;
        failuresRef.current += 1;
        nextRetryAtRef.current = Date.now() + backoffDelayMs(failuresRef.current);
        setFailures(failuresRef.current);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        setHidden(true);
        return;
      }
      setHidden(false);
      // Resume at once instead of waiting for the next interval tick.
      nextRetryAtRef.current = 0;
      void poll();
    };

    void poll();
    const timer = window.setInterval(() => {
      if (Date.now() < nextRetryAtRef.current) return; // still backing off
      void poll();
    }, intervalMs);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller?.abort();
    };
  }, [intervalMs]);

  const status: LiveStatus = hidden
    ? "paused"
    : failures > 0
      ? "reconnecting"
      : feed
        ? "live"
        : "loading";

  return { feed, status, lastFetchedAt, failures };
}
