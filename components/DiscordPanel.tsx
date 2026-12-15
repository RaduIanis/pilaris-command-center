"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  chartTooltipReducer,
  initialChartTooltipState,
  isChartTooltipVisible,
  type ChartPointerType,
  type ChartTooltipEvent,
} from "@/lib/chartTooltip";
import {
  discordChartPoints,
  discordWindowTotals,
  formatDiscordNet,
} from "@/lib/discord";
import { secondsAgo, timeAgo } from "@/lib/format";
import type { DiscordSnapshot } from "@/lib/types";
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
 * DISCORD card: total members, joins/leaves/net today, a grouped bar chart
 * of joins vs leaves per day for the last 14 days and the most recent
 * join/leave events. The chart tooltip appears only while interacting
 * (hover, press/drag, or keyboard focus) — never as a permanent box.
 */
export function DiscordPanel({ discord }: { discord: DiscordSnapshot | null }) {
  const [tooltip, setTooltip] = useState(initialChartTooltipState);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const dispatchTooltip = (event: ChartTooltipEvent) =>
    setTooltip((current) => chartTooltipReducer(current, event));

  const points = discordChartPoints(discord?.days ?? []);
  const totals = discordWindowTotals(discord?.days ?? []);
  const n = points.length;
  const max = Math.max(1, ...points.flatMap((point) => [point.joins, point.leaves]));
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
  const updatedAtMs = discord?.updated_at ? new Date(discord.updated_at).getTime() : NaN;
  const updatedLabel = Number.isNaN(updatedAtMs)
    ? "not connected yet"
    : `updated ${secondsAgo(updatedAtMs, now)}`;

  const stats: Array<{ label: string; value: number | null; net?: boolean }> = [
    { label: "Members", value: discord?.members ?? null },
    { label: "Joins today", value: discord?.joins_today ?? null },
    { label: "Leaves today", value: discord?.leaves_today ?? null },
    { label: "Net today", value: discord?.net_today ?? null, net: true },
  ];

  return (
    <div className="panel min-w-0 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Label>Discord</Label>
          <div className="tnum mt-2 text-[11px] text-muted">
            {highlighted
              ? `${highlighted.labelLong} · ${highlighted.joins} joins · ${highlighted.leaves} leaves · net ${formatDiscordNet(highlighted.net)}`
              : n > 0
                ? `${fmt(totals.joins)} joins · ${fmt(totals.leaves)} leaves in ${n} days`
                : "no data yet"}
          </div>
        </div>
        <span className="tnum text-[11px] text-muted">{updatedLabel}</span>
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <div className="label leading-[1.15]" style={{ fontSize: 8, letterSpacing: "0.08em" }}>
              {stat.label}
            </div>
            <div
              className={`tnum mt-2 truncate text-[15px] leading-none md:text-[17px] ${
                stat.value === null ? "text-muted" : stat.net && stat.value < 0 ? "text-[#f87171]" : "text-[#f2f2f4]"
              }`}
            >
              {stat.value === null ? (
                "—"
              ) : stat.net ? (
                formatDiscordNet(stat.value)
              ) : (
                <OdometerNumber value={stat.value} />
              )}
            </div>
          </div>
        ))}
      </div>

      {!discord || n === 0 ? (
        <p className="py-8 text-center text-[12px] text-muted">
          No Discord data yet — waiting for the first VPS push.
        </p>
      ) : (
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
              <div className="text-[9px] uppercase tracking-[0.12em] text-muted">{highlighted.labelLong}</div>
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#d6ff4f]" />
                  <span className="text-[10px] text-muted">Joins</span>
                  <span className="tnum ml-auto pl-3 text-[12px] leading-none text-[#f2f2f4]">{fmt(highlighted.joins)}</span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#f87171]" />
                  <span className="text-[10px] text-muted">Leaves</span>
                  <span className="tnum ml-auto pl-3 text-[12px] leading-none text-[#f2f2f4]">{fmt(highlighted.leaves)}</span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap border-t border-line pt-1">
                  <span className="text-[10px] uppercase tracking-[0.08em] text-muted">Net</span>
                  <span className="tnum ml-auto pl-3 text-[12px] leading-none text-lime">
                    {formatDiscordNet(highlighted.net)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="chart-fade-in h-auto w-full touch-pan-y"
            role="img"
            aria-label={`Discord joins and leaves per day over the last ${n} days`}
          >
            <line x1="0" y1={BASELINE + 0.5} x2={W} y2={BASELINE + 0.5} stroke="#22222a" strokeWidth="1" />
            <g>
              {points.map((point, index) => {
                const groupTotal = 2 * barW + barGap;
                const groupStart = index * slotW + slotW / 2 - groupTotal / 2;
                const joinsH = Math.max(point.joins > 0 ? 2 : 0, (point.joins / max) * (BASELINE - TOP));
                const leavesH = Math.max(point.leaves > 0 ? 2 : 0, (point.leaves / max) * (BASELINE - TOP));
                const dim = highlightedIndex !== null && index !== highlightedIndex;
                return (
                  <g key={point.date}>
                    {point.joins > 0 ? (
                      <rect
                        className="chart-bar"
                        style={{ animationDelay: `${index * 35}ms` }}
                        x={groupStart}
                        y={BASELINE - joinsH}
                        width={barW}
                        height={joinsH}
                        rx="2"
                        fill="#d6ff4f"
                        opacity={dim ? 0.45 : 0.85}
                      />
                    ) : null}
                    {point.leaves > 0 ? (
                      <rect
                        className="chart-bar"
                        style={{ animationDelay: `${index * 35 + 12}ms` }}
                        x={groupStart + barW + barGap}
                        y={BASELINE - leavesH}
                        width={barW}
                        height={leavesH}
                        rx="2"
                        fill="#f87171"
                        opacity={dim ? 0.45 : 0.85}
                      />
                    ) : null}
                  </g>
                );
              })}
            </g>
            {points.map((point, index) => (
              <rect
                key={`hit-${point.date}`}
                x={index * slotW}
                y={TOP - 6}
                width={slotW}
                height={BASELINE - TOP + 12}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${point.labelLong}: ${point.joins} joins, ${point.leaves} leaves, net ${formatDiscordNet(point.net)}`}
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
                <text key={point.date} x={x} y={LABEL_Y} textAnchor={anchor} fontSize="9" fill="#6c6c78">
                  {point.label}
                </text>
              );
            })}
          </svg>
        </div>
      )}

      <p className="tnum mt-3 text-[11px] text-muted">
        Joins <span className="text-[#d6ff4f]">■</span> · Leaves <span className="text-[#f87171]">■</span> · hover or press a
        bar for the exact day
      </p>

      {discord && discord.recent_events.length > 0 ? (
        <div className="mt-4 border-t border-line pt-3">
          <Label>Recent</Label>
          <ul className="mt-2 space-y-1.5">
            {discord.recent_events.slice(0, 10).map((event, index) => (
              <li key={`${event.at}-${event.username}-${index}`} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[12px] text-soft">{event.username}</span>
                <span className="tnum shrink-0 text-[11px] text-muted">
                  <span className={event.event === "join" ? "text-lime" : "text-[#f87171]"}>{event.event}</span>{" "}
                  · {timeAgo(event.at, now)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
