"use client";

import { useEffect, useState } from "react";
import { formatCompact, formatNumber } from "@/lib/format";

/**
 * Shows a number and counts up to it once on mount. The server render already holds
 * the final value, so the page is correct without JavaScript.
 */
export function CountUp({
  value,
  format = "compact",
  className = "",
}: {
  value: number;
  format?: "compact" | "number";
  className?: string;
}) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (value <= 0) {
      setShown(value);
      return;
    }
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(value);
      return;
    }
    let frame = 0;
    const duration = 700;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(value * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className={`tnum ${className}`}>{format === "number" ? formatNumber(shown) : formatCompact(shown)}</span>;
}
