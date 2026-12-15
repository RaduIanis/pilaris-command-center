"use client";

import { useEffect, useState } from "react";
import { secondsAgo } from "@/lib/format";
import type { LiveStatus } from "@/lib/useLiveFeed";

/**
 * Small discrete live status: a dot plus "live · updated 4s ago", ticking
 * every second. Shows "live paused" while the tab is hidden and
 * "reconnecting" while polls fail and back off.
 */
export function LiveIndicator({
  status,
  updatedAt,
  lastFetchedAt,
}: {
  status: LiveStatus;
  /** Feed-level updated_at (ISO), when a fetch has succeeded. */
  updatedAt: string | null;
  lastFetchedAt: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const updatedMs = updatedAt ? new Date(updatedAt).getTime() : lastFetchedAt;

  let text: string;
  let dotClass: string;
  if (status === "live") {
    text = updatedMs !== null && Number.isFinite(updatedMs)
      ? `live · updated ${secondsAgo(updatedMs, now)}`
      : "live";
    dotClass = "bg-lime";
  } else if (status === "paused") {
    text = "live paused";
    dotClass = "bg-muted";
  } else if (status === "reconnecting") {
    text = "reconnecting";
    dotClass = "bg-[#ff8080]";
  } else {
    text = "live · connecting";
    dotClass = "bg-muted";
  }

  return (
    <span className="inline-flex items-center gap-2 text-[11px] text-muted" role="status">
      <span className={`h-[7px] w-[7px] rounded-full ${dotClass}`} aria-hidden="true" />
      <span className="tnum">{text}</span>
    </span>
  );
}
