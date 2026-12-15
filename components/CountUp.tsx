"use client";

import { useEffect, useRef, useState } from "react";
import { countDirection, easeOutCubic, formatCompact, formatNumber } from "@/lib/format";

const DURATION_MS = 700;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Animated number. Counts from 0 on first mount, then eases from the previous
 * value to the new one over ~700ms whenever the value changes, with a small
 * up/down arrow and green/red tint against the previous value. The server
 * render already holds the final value, so the page is correct without
 * JavaScript. With prefers-reduced-motion there is no animation and no arrow:
 * just the new value.
 */
export function CountUp({
  value,
  format = "compact",
  className = "",
}: {
  value: number;
  format?: "compact" | "number" | "percent";
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const [direction, setDirection] = useState<"up" | "down" | "flat">("flat");
  const previousRef = useRef<number | null>(null);
  const firstRunRef = useRef(true);

  useEffect(() => {
    const previous = previousRef.current;
    const isFirst = firstRunRef.current;
    firstRunRef.current = false;
    previousRef.current = value;

    if (prefersReducedMotion()) {
      setShown(value);
      setDirection("flat");
      return;
    }

    const from = isFirst ? 0 : (previous ?? value);
    setDirection(isFirst ? "flat" : countDirection(previous, value));

    if (from === value) {
      setShown(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / DURATION_MS);
      setShown(from + (value - from) * easeOutCubic(progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const text =
    format === "number"
      ? formatNumber(shown)
      : format === "percent"
        ? `${shown.toFixed(1)}%`
        : formatCompact(shown);

  const tint =
    direction === "up" ? "#d6ff4f" : direction === "down" ? "#ff8080" : undefined;

  return (
    <span
      className={`tnum inline-flex items-center gap-1.5 ${className}`}
      style={tint ? { color: tint } : undefined}
      title={formatNumber(value)}
    >
      {direction === "up" ? (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
          <path d="M5 1.5 L9 8.5 L1 8.5 Z" fill="currentColor" />
        </svg>
      ) : direction === "down" ? (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
          <path d="M5 8.5 L1 1.5 L9 1.5 Z" fill="currentColor" />
        </svg>
      ) : null}
      {text}
    </span>
  );
}
