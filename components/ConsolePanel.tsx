"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  chartTooltipReducer,
  initialChartTooltipState,
  isChartTooltipVisible,
  type ChartPointerType,
  type ChartTooltipEvent,
} from "@/lib/chartTooltip";
import { consoleUpdatedLabel, hourlyConsoleHistory, type ConsoleDisplay } from "@/lib/console";
import { clockTime } from "@/lib/format";
import type { ConsoleSnapshot } from "@/lib/types";
import { OdometerNumber } from "./OdometerNumber";
import { Label } from "./ui";

const W = 360;
const H = 150;
const TOP = 12;
const BASELINE = 124;
const LABEL_Y = 142;

function toChartPointerType(pointerType: string): ChartPointerType {
  return pointerType === "touch" ? "touch" : pointerType === "pen" ? "pen" : "mouse";
}

function fmt(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat("en").format(value);
}

/**
 * CONSOLE card: live panel users/servers (players when obtainable), how
 * long ago the VPS push landed, and a small hourly history chart
 * (users vs servers per hour). The tooltip is interaction-only.
 * With no live push yet it falls back to the saved brand stats and says so.
 */
export function ConsolePanel({
  display,
  history,
}: {
  display: ConsoleDisplay;
  history: ConsoleSnapshot[];
}) {
  const [tooltip, setTooltip] = useState(initialChartTooltipState);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const dispatchTooltip = (event: ChartTooltipEvent) =>
    setTooltip((current) => chartTooltipReducer(current, event));

  const points = useMemo(() => hourlyConsoleHistory(history, 168).slice(-24), [history]);
  const n = points.length;
  const max = Math.max(1, ...points.flatMap((point) => [point.users ?? 0, point.servers ?? 0]));
  const slotW = n > 0 ? W / n : W;
  const barGap = 1.5;
  const groupW = Math.min(slotW * 0.72, 28);
  const barW = Math.max(2, (groupW - barGap) / 2);

  const highlightedIndex =
    isChartTooltipVisible(tooltip) && tooltip.index !== null && tooltip.index < n ? tooltip.index : null;
  const highlighted = highlightedIndex !== null ? (points[highlightedIndex] ?? null) : null;

  const indexFromClientX = (clientX: number): number | null => {
    const wrap = chartWrapRef.current;
    if (!wrap || n === 0) return null;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const index = Math.floor(((clientX - rect.left) / rect.width) * n);
    return Math.min(n - 1, Math.max(0, index));
  };

  const onChartPointer = (type: "pointerEnter" | "pointerMove" | "pointerDown") => (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const index = indexFromClientX(event.clientX);
    if (index === null) return;
    dispatchTooltip({ type, index, pointerType: toChartPointerType(event.pointerType) });
    if (type === "pointerDown") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* capture is a progressive enhancement for touch-drags */
      }
    }
  };

  const axisIndexes = n === 0 ? [] : [...new Set([0, Math.floor(n / 2), n - 1])];
  const updatedLabel = display.live
    ? consoleUpdatedLabel(display.updated_at, now)
    : "console not connected yet";

  const stats: Array<{ label: string; value: number | null }> = [
    { label: "Users", value: display.users },
    { label: "Servers", value: display.servers },
    { label: "Players", value: display.players },
  ];

  return (
    <div className="panel min-w-0 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Label>Console</Label>
          <div className="tnum mt-2 text-[11px] text-muted">
            {highlighted
              ? `${clockTime(highlighted.captured_at)} · ${fmt(highlighted.users)} users · ${fmt(highlighted.servers)} servers`
              : display.live
                ? "live panel numbers"
                : "showing saved stats"}
          </div>
        </div>
        <span className="tnum text-[11px] text-muted">{updatedLabel}</span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <div className="label leading-[1.15]" style={{ fontSize: 8, letterSpacing: "0.08em" }}>
              {stat.label}
            </div>
            <div
              className={`tnum mt-2 truncate text-[15px] leading-none md:text-[17px] ${
                stat.value === null ? "text-muted" : "text-[#f2f2f4]"
              }`}
            >
              {stat.value === null ? "—" : <OdometerNumber value={stat.value} />}
            </div>
          </div>
        ))}
      </div>

      {n >= 2 ? (
        <div
          ref={chartWrapRef}
          className="relative mt-4 touch-pan-y"
          onPointerEnter={onChartPointer("pointerEnter")}
          onPointerMove={onChartPointer("pointerMove")}
          onPointerDown={onChartPointer("pointerDown")}
          onPointerUp={(event) =>
            dispatchTooltip({ type: "pointerUp", pointerType: toChartPointerType(event.pointerType) })
          }
          onPointerCancel={(event) =>
            dispatchTooltip({ type: "pointerCancel", pointerType: toChartPointerType(event.pointerType) })
          }
          onPointerLeave={() => dispatchTooltip({ type: "pointerLeave" })}
        >
          {highlighted && highlightedIndex !== null ? (
            <div
              data-chart-tooltip="true"
              aria-live="polite"
              className="pointer-events-none absolute -top-1 z-10 rounded-lg border border-lime/35 bg-ink px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
              style={{
                left: `${((highlightedIndex + 0.5) / n) * 100}%`,
                transform:
                  highlightedIndex / n < 0.18
                    ? "translateX(0)"
                    : highlightedIndex / n > 0.82
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
              }}
            >
              <div className="tnum text-[9px] uppercase tracking-[0.12em] text-muted">
                {clockTime(highlighted.captured_at)}
              </div>
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#67e8f9]" />
                  <span className="text-[10px] text-muted">Users</span>
                  <span className="tnum ml-auto pl-3 text-[12px] leading-none text-[#f2f2f4]">
                    {fmt(highlighted.users)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#d6ff4f]" />
                  <span className="text-[10px] text-muted">Servers</span>
                  <span className="tnum ml-auto pl-3 text-[12px] leading-none text-[#f2f2f4]">
                    {fmt(highlighted.servers)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="chart-fade-in h-auto w-full touch-pan-y"
            role="img"
            aria-label="Hourly console users and servers history"
          >
            <line x1="0" y1={BASELINE + 0.5} x2={W} y2={BASELINE + 0.5} stroke="#22222a" strokeWidth="1" />
            <g>
              {points.map((point, index) => {
                const groupTotal = 2 * barW + barGap;
                const groupStart = index * slotW + slotW / 2 - groupTotal / 2;
                const usersH = point.users === null ? 0 : Math.max(point.users > 0 ? 2 : 0, (point.users / max) * (BASELINE - TOP));
                const serversH =
                  point.servers === null ? 0 : Math.max(point.servers > 0 ? 2 : 0, (point.servers / max) * (BASELINE - TOP));
                const dim = highlightedIndex !== null && index !== highlightedIndex;
                return (
                  <g key={point.hour}>
                    {point.users !== null && point.users > 0 ? (
                      <rect
                        className="chart-bar"
                        style={{ animationDelay: `${index * 35}ms` }}
                        x={groupStart}
                        y={BASELINE - usersH}
                        width={barW}
                        height={usersH}
                        rx="2"
                        fill="#67e8f9"
                        opacity={dim ? 0.45 : 0.85}
                      />
                    ) : null}
                    {point.servers !== null && point.servers > 0 ? (
                      <rect
                        className="chart-bar"
                        style={{ animationDelay: `${index * 35 + 12}ms` }}
                        x={groupStart + barW + barGap}
                        y={BASELINE - serversH}
                        width={barW}
                        height={serversH}
                        rx="2"
                        fill="#d6ff4f"
                        opacity={dim ? 0.45 : 0.85}
                      />
                    ) : null}
                  </g>
                );
              })}
            </g>
            {points.map((point, index) => (
              <rect
                key={`hit-${point.hour}`}
                x={index * slotW}
                y={TOP - 6}
                width={slotW}
                height={BASELINE - TOP + 12}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${clockTime(point.captured_at)}: ${fmt(point.users)} users, ${fmt(point.servers)} servers`}
                onFocus={() => dispatchTooltip({ type: "focus", index })}
                onBlur={() => dispatchTooltip({ type: "blur" })}
                className="cursor-pointer outline-none"
              />
            ))}
            {axisIndexes.map((index) => {
              const point = points[index];
              if (!point) return null;
              const anchor = index === 0 ? "start" : index === n - 1 ? "end" : "middle";
              const x = index === 0 ? 0 : index === n - 1 ? W : index * slotW + slotW / 2;
              return (
                <text key={point.hour} x={x} y={LABEL_Y} textAnchor={anchor} fontSize="9" fill="#6c6c78">
                  {clockTime(point.captured_at)}
                </text>
              );
            })}
          </svg>
        </div>
      ) : (
        <p className="mt-4 text-[12px] text-muted">
          Hourly history builds up as the console pushes land (every 2 minutes).
        </p>
      )}

      <p className="tnum mt-3 text-[11px] text-muted">
        Users <span className="text-[#67e8f9]">■</span> · Servers <span className="text-[#d6ff4f]">■</span> · per hour
      </p>
    </div>
  );
}
