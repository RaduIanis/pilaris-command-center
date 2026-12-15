"use client";

import { useEffect, useState } from "react";
import { liveBadgeLabel } from "@/lib/live";
import type { LiveStatus } from "@/lib/useLiveFeed";
import { SkeletonBar } from "./Skeleton";

/**
 * Small discrete live status: a dot plus "live · updated 4s ago", ticking
 * every second. The age is always computed from the last successful fetch
 * (`lastFetchedAt`), so a failed poll never resets it to 0. Shows
 * "live paused" while the tab is hidden and, only after 3 consecutive
 * failed polls, "reconnecting · updated Ns ago" with the last numbers kept.
 * The fixed min-width reserves space for the longest label so the header
 * does not jump when the text changes. While still connecting (no fetch
 * has landed yet) only a skeleton bar shows — no "connecting" text and no
 * placeholder numbers.
 */
export function LiveIndicator({
  status,
  lastFetchedAt,
}: {
  status: LiveStatus;
  /** Epoch ms of the last successful fetch, or null before the first one. */
  lastFetchedAt: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (status === "loading") {
    return (
      <span
        className="inline-flex min-w-[13rem] shrink-0 items-center gap-2 whitespace-nowrap"
        role="status"
        aria-label="Loading"
      >
        <span className="h-[7px] w-[7px] shrink-0 animate-pulse rounded-full bg-muted" aria-hidden="true" />
        <SkeletonBar className="h-[10px] w-[7.5rem]" />
      </span>
    );
  }

  const text = liveBadgeLabel(status, lastFetchedAt, now);
  const dotClass =
    status === "live"
      ? "bg-lime"
      : status === "reconnecting"
        ? "bg-[#ff8080]"
        : "bg-muted";

  return (
    <span
      className="inline-flex min-w-[13rem] shrink-0 items-center gap-2 whitespace-nowrap text-[11px] text-muted"
      role="status"
    >
      <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
      <span className="tnum">{text}</span>
    </span>
  );
}
