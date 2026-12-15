"use client";

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  cumulativeSeries,
  smoothPath,
  type CumulativePoint,
  type DailyPoint,
  type TopClipEntry,
} from "@/lib/chartData";
import {
  chartTooltipReducer,
  initialChartTooltipState,
  isChartTooltipVisible,
  type ChartPointerType,
  type ChartTooltipEvent,
} from "@/lib/chartTooltip";
import { postedAgeLabel } from "@/lib/format";
import { formatMetricValue, PLATFORM_BADGE } from "@/lib/stats";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/lib/types";
import { OdometerNumber } from "./OdometerNumber";
import { Label } from "./ui";

const W = 360;
const H = 176;
const TOP = 12;
const BASELINE = 146;
const LABEL_Y = 164;

const PLATFORM_COLOR: Record<Platform, string> = {
  tiktok: "#67e8f9",
  youtube: "#f87171",
  instagram: "#d6ff4f",
};

type Mode = "daily" | "cumulative";
const RANGES = [7, 14, 30] as const;

function fmt(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("en").format(value);
}

function sumKnown(values: Array<number | null>): number | null {
  let total: number | null = null;
  for (const value of values) if (value !== null) total = (total ?? 0) + value;
  return total;
}

function toChartPointerType(pointerType: string): ChartPointerType {
  return pointerType === "touch" ? "touch" : pointerType === "pen" ? "pen" : "mouse";
}

/**
 * All-platform views chart: per-day grouped bars (TikTok / YouTube Shorts /
 * Instagram side by side) or a stacked cumulative area, over the last
 * 7/14/30 days. The legend toggles each platform on and off (at least one
 * platform always stays visible). No tooltip is shown by default: it
 * appears only while the user hovers with a mouse, presses/drags on the
 * chart, or focuses a point, and hides again on release/leave. While
 * interacting, the pointed-at day's exact per-platform numbers (plus the
 * total) show in the tooltip and in the header; otherwise the header
 * shows the window total. Null platform-days have no bar (honest gap);
 * cumulative series carry the last known total forward until the next
 * known day.
 */
export function ViewsChartPanel({ points }: { points: DailyPoint[] }) {
  const [range, setRange] = useState<number>(14);
  const [mode, setMode] = useState<Mode>("daily");
  const [tooltip, setTooltip] = useState(initialChartTooltipState);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const dispatchTooltip = (event: ChartTooltipEvent) =>
    setTooltip((current) => chartTooltipReducer(current, event));
  const [visiblePlatforms, setVisiblePlatforms] = useState<Record<Platform, boolean>>({
    tiktok: true,
    youtube: true,
    instagram: true,
  });

  const shownPlatforms = PLATFORMS.filter((platform) => visiblePlatforms[platform]);

  const cumulative = useMemo(() => cumulativeSeries(points), [points]);
  const visible = useMemo(() => cumulative.slice(-range), [cumulative, range]);

  const valueAt = (point: CumulativePoint, platform: Platform): number | null =>
    mode === "daily" ? point.byPlatform[platform].views : point.cumulativeByPlatform[platform];

  const totalAt = (point: CumulativePoint): number | null =>
    sumKnown(shownPlatforms.map((platform) => valueAt(point, platform)));

  const windowByPlatform = useMemo(() => {
    const totals: Record<Platform, number | null> = { tiktok: null, youtube: null, instagram: null };
    for (const platform of PLATFORMS) {
      totals[platform] = sumKnown(visible.map((point) => point.byPlatform[platform].views));
    }
    return totals;
  }, [visible]);

  const windowTotal = sumKnown(shownPlatforms.map((platform) => windowByPlatform[platform]));
  const hasData = visible.some((point) => totalAt(point) !== null);

  const n = visible.length;

  // Tooltip is interaction-only: no point is highlighted until the user
  // hovers/presses/drags/focuses. The header then shows that day; when
  // idle it shows the whole-window total instead of a pinned last point.
  const highlightedIndex =
    isChartTooltipVisible(tooltip) && tooltip.index !== null && tooltip.index < n
      ? tooltip.index
      : null;
  const highlighted = highlightedIndex !== null ? (visible[highlightedIndex] ?? null) : null;
  const highlightedValue = highlighted ? totalAt(highlighted) : null;
  const headerValue = highlighted ? highlightedValue : windowTotal;

  const slotW = n > 0 ? W / n : W;

  const togglePlatform = (platform: Platform) => {
    setVisiblePlatforms((current) => {
      if (current[platform] && shownPlatforms.length <= 1) return current;
      return { ...current, [platform]: !current[platform] };
    });
  };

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

  // Daily grouped bars: scale against the largest visible platform-day.
  const dailyMax = Math.max(
    1,
    ...visible.flatMap((point) =>
      shownPlatforms.map((platform) => point.byPlatform[platform].views ?? 0),
    ),
  );
  const barGap = 1.5;
  const groupW = Math.min(slotW * 0.76, shownPlatforms.length * 14);
  const barW = Math.max(2, (groupW - barGap * (shownPlatforms.length - 1)) / Math.max(1, shownPlatforms.length));

  // Cumulative stacked area: each visible platform is a layer over the ones below.
  const stackLayers = (() => {
    if (mode !== "cumulative" || n === 0) return [];
    const cumAt = (point: CumulativePoint, platform: Platform) => point.cumulativeByPlatform[platform] ?? 0;
    const maxStack = Math.max(
      1,
      ...visible.map((point) => shownPlatforms.reduce((sum, platform) => sum + cumAt(point, platform), 0)),
    );
    const xAt = (index: number) => (n <= 1 ? W / 2 : 8 + (index / (n - 1)) * (W - 16));
    const yAt = (value: number) => BASELINE - (value / maxStack) * (BASELINE - TOP);
    return shownPlatforms.map((platform, layerIndex) => {
      const below = shownPlatforms.slice(0, layerIndex);
      const topPts = visible.map((point, index) => {
        const top = below.reduce((sum, p) => sum + cumAt(point, p), 0) + cumAt(point, platform);
        return { x: xAt(index), y: yAt(top) };
      });
      const bottomPts = visible.map((point, index) => {
        const bottom = below.reduce((sum, p) => sum + cumAt(point, p), 0);
        return { x: xAt(index), y: yAt(bottom) };
      });
      const topPath = smoothPath(topPts);
      const bottomBack = [...bottomPts]
        .reverse()
        .map((point) => `L${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(" ");
      return {
        platform,
        topPts,
        areaPath: topPath ? `${topPath} ${bottomBack} Z` : "",
        topPath,
      };
    });
  })();

  const onlyPlatform = shownPlatforms.length === 1 ? shownPlatforms[0] : null;

  return (
    <div className="panel min-w-0 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Label>Views by platform</Label>
          <div className="tnum mt-2 flex items-baseline gap-2">
            <span className="text-[26px] leading-none text-[#f2f2f4]">
              {headerValue === null ? <span className="text-[16px] text-muted">no data</span> : <OdometerNumber value={headerValue} />}
            </span>
            <span className="text-[11px] text-muted">
              {highlighted
                ? `${
                    onlyPlatform
                      ? `${PLATFORM_LABEL[onlyPlatform]} ${mode === "daily" ? "views that day" : "cumulative views"}`
                      : mode === "daily"
                        ? "total views that day"
                        : "total cumulative views"
                  } · ${highlighted.labelLong}`
                : onlyPlatform
                  ? `${PLATFORM_LABEL[onlyPlatform]} views in window`
                  : "total views in window"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Chart mode" className="inline-flex rounded-full border border-line p-1">
            {(["daily", "cumulative"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={`rounded-full px-3 py-[5px] text-[10px] font-medium uppercase tracking-[0.08em] transition-colors ${
                  mode === option ? "bg-lime text-ink" : "text-muted hover:text-soft"
                }`}
              >
                {option === "daily" ? "Daily" : "Cumulative"}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Chart range" className="inline-flex rounded-full border border-line p-1">
            {RANGES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={range === option}
                onClick={() => setRange(option)}
                className={`tnum rounded-full px-2.5 py-[5px] text-[10px] font-medium transition-colors ${
                  range === option ? "bg-lime text-ink" : "text-muted hover:text-soft"
                }`}
              >
                {option}d
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Chart platforms">
        {PLATFORMS.map((platform) => {
          const active = visiblePlatforms[platform];
          return (
            <button
              key={platform}
              type="button"
              aria-pressed={active}
              aria-label={`${PLATFORM_LABEL[platform]} ${active ? "shown" : "hidden"} — toggle`}
              onClick={() => togglePlatform(platform)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[5px] text-[11px] transition-opacity ${
                active ? "border-line bg-ink text-soft" : "border-line text-muted opacity-45"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-[8px] w-[8px] shrink-0 rounded-full"
                style={{ backgroundColor: PLATFORM_COLOR[platform] }}
              />
              <span>{PLATFORM_LABEL[platform]}</span>
              <span className="tnum text-[10px] text-muted">{fmt(windowByPlatform[platform])}</span>
            </button>
          );
        })}
      </div>

      {!hasData || n === 0 ? (
        <p className="py-10 text-center text-[12px] text-muted">No views in this window yet.</p>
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
                {shownPlatforms.map((platform) => (
                  <div key={platform} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      aria-hidden="true"
                      className="h-[7px] w-[7px] shrink-0 rounded-full"
                      style={{ backgroundColor: PLATFORM_COLOR[platform] }}
                    />
                    <span className="text-[10px] text-muted">{PLATFORM_LABEL[platform]}</span>
                    <span className="tnum ml-auto pl-3 text-[12px] leading-none text-[#f2f2f4]">
                      {fmt(valueAt(highlighted, platform))}
                    </span>
                  </div>
                ))}
                {shownPlatforms.length > 1 ? (
                  <div className="flex items-center gap-1.5 whitespace-nowrap border-t border-line pt-1">
                    <span className="text-[10px] uppercase tracking-[0.08em] text-muted">Total</span>
                    <span className="tnum ml-auto pl-3 text-[12px] leading-none text-lime">{fmt(highlightedValue)}</span>
                  </div>
                ) : null}
              </div>
              <div className="tnum mt-1 text-[9px] text-muted">{mode === "daily" ? "views that day" : "cumulative"}</div>
            </div>
          ) : null}

          <svg
            key={`${mode}-${range}-${shownPlatforms.join("-")}`}
            viewBox={`0 0 ${W} ${H}`}
            className="chart-fade-in h-auto w-full touch-pan-y"
            role="img"
            aria-label={`Views by platform chart, ${mode} mode over the last ${range} days, showing ${shownPlatforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`}
          >
            <line x1="0" y1={BASELINE + 0.5} x2={W} y2={BASELINE + 0.5} stroke="#22222a" strokeWidth="1" />

            {mode === "daily" ? (
              <g>
                {visible.map((point, index) => {
                  const groupTotal = shownPlatforms.length * barW + (shownPlatforms.length - 1) * barGap;
                  const groupStart = index * slotW + slotW / 2 - groupTotal / 2;
                  return shownPlatforms.map((platform, platformIndex) => {
                    const value = point.byPlatform[platform].views;
                    if (value === null) return null;
                    const barH = Math.max(2, (value / dailyMax) * (BASELINE - TOP));
                    return (
                      <rect
                        key={`${point.key}-${platform}`}
                        className="chart-bar"
                        style={{ animationDelay: `${index * 35 + platformIndex * 12}ms` }}
                        x={groupStart + platformIndex * (barW + barGap)}
                        y={BASELINE - barH}
                        width={barW}
                        height={barH}
                        rx="2"
                        fill={PLATFORM_COLOR[platform]}
                        opacity={highlightedIndex === null ? 0.82 : index === highlightedIndex ? 1 : 0.45}
                      />
                    );
                  });
                })}
              </g>
            ) : (
              <g>
                {stackLayers.map((layer) =>
                  layer.areaPath ? (
                    <path key={layer.platform} d={layer.areaPath} fill={PLATFORM_COLOR[layer.platform]} opacity="0.45" />
                  ) : null,
                )}
                {stackLayers.map((layer) =>
                  layer.topPath ? (
                    <path
                      key={`line-${layer.platform}`}
                      d={layer.topPath}
                      fill="none"
                      stroke={PLATFORM_COLOR[layer.platform]}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null,
                )}
                {highlighted && highlightedIndex !== null
                  ? stackLayers.map((layer) => {
                      const point = layer.topPts[highlightedIndex];
                      return point ? (
                        <circle
                          key={`sel-${layer.platform}`}
                          cx={point.x}
                          cy={point.y}
                          r="4"
                          fill={PLATFORM_COLOR[layer.platform]}
                          stroke="#0b0b0d"
                          strokeWidth="1.5"
                        />
                      ) : null;
                    })
                  : null}
              </g>
            )}

            {visible.map((point, index) => (
              <rect
                key={`hit-${point.key}`}
                x={index * slotW}
                y={TOP - 6}
                width={slotW}
                height={BASELINE - TOP + 12}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${point.labelLong}: ${shownPlatforms
                  .map((platform) => `${PLATFORM_LABEL[platform]} ${fmt(valueAt(point, platform))}`)
                  .join(", ")}${shownPlatforms.length > 1 ? `, Total ${fmt(totalAt(point))}` : ""}, ${mode === "daily" ? "views" : "cumulative views"}`}
                onFocus={() => dispatchTooltip({ type: "focus", index })}
                onBlur={() => dispatchTooltip({ type: "blur" })}
                className="cursor-pointer outline-none"
              />
            ))}

            {axisIndexes.map((index) => {
              const point = visible[index];
              if (!point) return null;
              const anchor = index === 0 ? "start" : index === n - 1 ? "end" : "middle";
              const x = index === 0 ? 0 : index === n - 1 ? W : index * slotW + slotW / 2;
              return (
                <text key={point.key} x={x} y={LABEL_Y} textAnchor={anchor} fontSize="9" fill="#6c6c78">
                  {point.label}
                </text>
              );
            })}
          </svg>
        </div>
      )}

      <p className="tnum mt-3 text-[11px] text-muted">
        {fmt(windowTotal)} views in window · hover or press a bar for the exact day
      </p>
    </div>
  );
}

/**
 * Horizontal engagement bars for the top clips (ranked by total views across
 * TikTok + Shorts + Instagram). Tapping a row selects it and shows its exact
 * per-platform numbers underneath; the play button opens the preview player.
 * Bar length is relative to the most engaging clip in the list.
 */
export function EngagementBars({
  entries,
  onPlay,
}: {
  entries: TopClipEntry[];
  onPlay?: (entry: TopClipEntry) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find((entry) => entry.clip.id === selectedId) ?? entries[0] ?? null;
  const maxEngagement = entries.reduce((max, entry) => Math.max(max, entry.engagement ?? 0), 0);

  if (entries.length === 0) {
    return <p className="py-4 text-[12px] text-muted">No clip views yet.</p>;
  }

  return (
    <div>
      <div className="space-y-2">
        {entries.map((entry, index) => {
          const active = selected?.clip.id === entry.clip.id;
          const pct = entry.engagement === null || maxEngagement <= 0 ? 0 : (entry.engagement / maxEngagement) * 100;
          return (
            <button
              key={entry.clip.id}
              type="button"
              onClick={() => setSelectedId(entry.clip.id)}
              aria-pressed={active}
              aria-label={`${entry.clip.hook}: engagement ${entry.engagement === null ? "no data" : `${(entry.engagement * 100).toFixed(1)}%`}, ${fmt(entry.views)} total views`}
              className={`block w-full rounded-xl border px-3 py-[10px] text-left transition-colors ${
                active ? "border-lime/45 bg-[#171a10]" : "border-line bg-ink hover:border-[#33333d]"
              }`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[12px] text-soft">
                  <span className="tnum mr-2 text-[10px] text-muted">{String(index + 1).padStart(2, "0")}</span>
                  {entry.clip.hook}
                </span>
                <span className={`tnum shrink-0 text-[12px] ${entry.engagement === null ? "text-muted" : "text-lime"}`}>
                  {entry.engagement === null ? "—" : <OdometerNumber value={entry.engagement * 100} decimals={1} suffix="%" />}
                </span>
              </span>
              <span className="mt-2 block h-[6px] overflow-hidden rounded-full bg-line">
                <span
                  key={`${entry.clip.id}-${active}`}
                  className="chart-grow-x block h-full rounded-full bg-lime"
                  style={{ width: `${Math.max(pct, entry.engagement !== null && entry.engagement > 0 ? 2 : 0)}%` }}
                />
              </span>
            </button>
          );
        })}
      </div>

      {selected ? (
        <div aria-live="polite" className="mt-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-[11px] text-muted">{postedAgeLabel(selected.clip.posted_at)} · all platforms</span>
            <span className="tnum text-[12px] text-soft">
              <OdometerNumber value={selected.views} /> total views
            </span>
            <span className="tnum text-[12px] text-soft">
              {selected.likes === null ? "—" : <OdometerNumber value={selected.likes} />} likes
            </span>
            <span className="tnum text-[12px] text-soft">
              {selected.comments === null ? "—" : <OdometerNumber value={selected.comments} />} comments
            </span>
            {onPlay ? (
              <button
                type="button"
                onClick={() => onPlay(selected)}
                className="ml-auto rounded-full border border-line px-3 py-[5px] text-[11px] text-muted transition-colors hover:border-lime/50 hover:text-lime"
              >
                Play
              </button>
            ) : null}
          </div>
          <p className="tnum mt-2 text-[11px] text-muted">
            {PLATFORMS.map((platform) => `${PLATFORM_BADGE[platform]} ${formatMetricValue(selected.viewsByPlatform[platform])}`).join(" · ")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
