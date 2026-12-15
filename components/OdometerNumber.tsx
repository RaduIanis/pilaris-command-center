"use client";

import { useEffect, useState } from "react";
import { formatExact, odometerDigitColumns } from "@/lib/format";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Exact-number odometer, used for every numeric counter on the dashboard.
 * Renders the full grouped value (17,142 — never abbreviated) with one
 * rolling column per digit: on mount every column starts at 0 and rolls to
 * its digit, and on later updates only the digits that change roll, so the
 * count visibly flows to the new total. Columns are keyed by position from
 * the right, so a change in digit count keeps the existing columns in place
 * and rolls in the new leading column from 0. `decimals` keeps that many
 * fraction digits rolling too (averages, percentages); `suffix` is a static
 * trailing character such as "%". `prefers-reduced-motion` disables the
 * roll (see globals.css).
 */
export function OdometerNumber({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const columns = odometerDigitColumns(value, decimals);
  const digitsFromRight = columns
    .filter((column) => column.digit !== null)
    .map((column) => column.digit as number)
    .reverse();

  // Columns always start at 0 (also on first mount after hydration), then
  // roll to the target digits in the effect below. `shown` is indexed by
  // position from the right (0 = units), matching odometerDigitColumns.
  const [shown, setShown] = useState<number[]>(() => digitsFromRight.map(() => 0));

  const digitsKey = digitsFromRight.join(",");
  useEffect(() => {
    const target = digitsKey ? digitsKey.split(",").map(Number) : [0];
    let frame = 0;
    frame = requestAnimationFrame(() => setShown(target));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digitsKey]);

  return (
    <span
      className={`tnum inline-flex items-baseline leading-none ${className}`}
      role="img"
      aria-label={`${formatExact(value, decimals)}${suffix}`}
    >
      <span aria-hidden="true" className="inline-flex items-baseline">
        {columns.map((column, index) => {
          if (column.digit === null || column.positionFromRight === null) {
            return (
              <span key={`sep-${index}`} className="odometer-sep">
                {column.char}
              </span>
            );
          }
          const digit = shown[column.positionFromRight] ?? 0;
          return (
            <span key={`digit-${column.positionFromRight}`} className="odometer-cell">
              <span
                className="odometer-strip"
                style={{ transform: `translateY(${-digit}em)` }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className="odometer-digit">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
        {suffix ? <span className="odometer-sep">{suffix}</span> : null}
      </span>
    </span>
  );
}
