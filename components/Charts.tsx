"use client";

import { useMemo, useState } from "react";
import {
  cumulativeSeries,
  linePoints,
  smoothPath,
  type DailyPoint,
  type InstagramClipEntry,
} from "@/lib/chartData";
import { postedAgeLabel } from "@/lib/format";
import { OdometerNumber } from "./OdometerNumber";
import { Label } from "./ui";

const W = 360;
const H = 176;
const TOP = 12;
const BASELINE = 146;
const LABEL_Y = 164;

const LIME = "#d6ff4f";
const BAR = "#77913a";
const BAR_DIM = "#46522a";

type Mode = "daily" | "cumulative";
const RANGES = [7, 14, 30] as const;

function fmt(value: number | null): string {
  return value === null ? "no data" : new Intl.NumberFormat("en").format(value);
}

/**
 * Instagram views chart: daily bars or a cumulative smooth area, over the
 * last 7/14/30 days. Bars, line points and the axis respond to hover, tap
 * and focus — the selected point shows exact numbers in a tooltip and in
 * the header readout. Bars and the area animate in on mount and whenever
 * the mode or range changes (the chart remounts via `key`). Null days have
 * no bar (honest gap); cumulative carries the last known total across them.
 */
export function ViewsChartPanel({ points }: { points: DailyPoint[] }) {
  const [range, setRange] = useState<number>(14);
  const [mode, setMode] = useState<Mode>("daily");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const cumulative = useMemo(() => cumulativeSeries(points), [points]);
  const visible = useMemo(() => cumulative.slice(-range), [cumulative, range]);
  const values = visible.map((point) => (mode === "daily" ? point.views : point.cumulative));

  const selectedIndex = (() => {
    const byKey = selectedKey ? visible.findIndex((point) => point.key === selectedKey) : -1;
    if (byKey >= 0) return byKey;
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      if (values[i] !== null && values[i] !== undefined) return i;
    }
    return Math.max(0, visible.length - 1);
  })();

  const selected = visible[selectedIndex] ?? null;
  const selectedValue = selected ? values[selectedIndex] ?? null : null;
  const windowTotal = visible.reduce((sum, point) => sum + (point.views ?? 0), 0);
  const hasData = values.some((value) => value !== null);

  const n = visible.length;
  const slotW = n > 0 ? W / n : W;
  const barW = Math.max(3, Math.min(26, slotW * 0.6));
  const linePts = useMemo(
    () => linePoints(values, W, BASELINE, 8, TOP),
    [values],
  );
  const knownLine = linePts.filter((point) => point !== null);
  const linePath = smoothPath(knownLine);
  const areaPath =
    linePath && knownLine.length > 0
      ? `${linePath} L${knownLine[knownLine.length - 1]?.x.toFixed(1)} ${BASELINE} L${knownLine[0]?.x.toFixed(1)} ${BASELINE} Z`
      : "";

  const select = (index: number) => {
    const point = visible[index];
    if (point) setSelectedKey(point.key);
  };

  const axisIndexes = n === 0 ? [] : [...new Set([0, Math.floor(n / 2), n - 1])];

  return (
    <div className="panel min-w-0 p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Label>Instagram views</Label>
          <div className="tnum mt-2 flex items-baseline gap-2">
            <span className="text-[26px] leading-none text-[#f2f2f4]">
              {selectedValue === null ? <span className="text-[16px] text-muted">no data</span> : <OdometerNumber value={selectedValue} />}
            </span>
            <span className="text-[11px] text-muted">
              {mode === "daily" ? "views that day" : "cumulative views"}
              {selected ? ` · ${selected.labelLong}` : ""}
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

      {!hasData || n === 0 ? (
        <p className="py-10 text-center text-[12px] text-muted">No Instagram views in this window yet.</p>
      ) : (
        <div className="relative mt-4">
          {selected ? (
            <div
              aria-live="polite"
              className="pointer-events-none absolute -top-1 z-10 whitespace-nowrap rounded-lg border border-lime/35 bg-ink px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
              style={{
                left: `${((selectedIndex + 0.5) / n) * 100}%`,
                transform: selectedIndex / n < 0.18 ? "translateX(0)" : selectedIndex / n > 0.82 ? "translateX(-100%)" : "translateX(-50%)",
              }}
            >
              <div className="text-[9px] uppercase tracking-[0.12em] text-muted">{selected.labelLong}</div>
              <div className="tnum mt-1 text-[13px] leading-none text-[#f2f2f4]">
                {mode === "daily" ? fmt(selected.views) : fmt(selected.cumulative)}
                <span className="ml-1 text-[10px] text-muted">{mode === "daily" ? "views" : "total"}</span>
              </div>
              {mode === "cumulative" ? (
                <div className="tnum mt-1 text-[10px] text-muted">{fmt(selected.views)} that day</div>
              ) : null}
            </div>
          ) : null}

          <svg
            key={`${mode}-${range}`}
            viewBox={`0 0 ${W} ${H}`}
            className="chart-fade-in h-auto w-full touch-manipulation"
            role="img"
            aria-label={`Instagram views chart, ${mode} mode over the last ${range} days`}
          >
            <defs>
              <linearGradient id="ig-area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LIME} stopOpacity="0.32" />
                <stop offset="100%" stopColor={LIME} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1="0" y1={BASELINE + 0.5} x2={W} y2={BASELINE + 0.5} stroke="#22222a" strokeWidth="1" />

            {mode === "daily" ? (
              <g>
                {visible.map((point, index) => {
                  const value = point.views;
                  if (value === null) return null;
                  const max = Math.max(...values.filter((entry): entry is number => entry !== null), 1);
                  const barH = Math.max(2, (value / max) * (BASELINE - TOP));
                  const x = index * slotW + (slotW - barW) / 2;
                  return (
                    <rect
                      key={point.key}
                      className="chart-bar"
                      style={{ animationDelay: `${index * 35}ms` }}
                      x={x}
                      y={BASELINE - barH}
                      width={barW}
                      height={barH}
                      rx="2"
                      fill={index === selectedIndex ? LIME : index === n - 1 ? BAR : BAR_DIM}
                      opacity={index === selectedIndex ? 1 : 0.9}
                    />
                  );
                })}
              </g>
            ) : (
              <g>
                {areaPath ? <path d={areaPath} fill="url(#ig-area-fill)" /> : null}
                {linePath ? (
                  <path d={linePath} fill="none" stroke={LIME} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                ) : null}
                {knownLine.map((point) =>
                  point.index === selectedIndex ? (
                    <circle key={point.index} cx={point.x} cy={point.y} r="4.5" fill={LIME} stroke="#0b0b0d" strokeWidth="1.5" />
                  ) : n <= 14 ? (
                    <circle key={point.index} cx={point.x} cy={point.y} r="2" fill={LIME} opacity="0.55" />
                  ) : null,
                )}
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
                aria-label={`${point.labelLong}: ${fmt(mode === "daily" ? point.views : point.cumulative)} views`}
                onPointerEnter={() => select(index)}
                onPointerDown={() => select(index)}
                onFocus={() => select(index)}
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
        {fmt(windowTotal)} views in window · tap a bar or point for the exact day
      </p>
    </div>
  );
}

/**
 * Horizontal engagement bars for the top Instagram clips. Tapping a row
 * selects it and shows its exact Instagram numbers underneath; the play
 * button opens the preview player. Bar length is relative to the most
 * engaging clip in the list.
 */
export function EngagementBars({
  entries,
  onPlay,
}: {
  entries: InstagramClipEntry[];
  onPlay?: (entry: InstagramClipEntry) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find((entry) => entry.clip.id === selectedId) ?? entries[0] ?? null;
  const maxEngagement = entries.reduce((max, entry) => Math.max(max, entry.engagement ?? 0), 0);

  if (entries.length === 0) {
    return <p className="py-4 text-[12px] text-muted">No Instagram views yet.</p>;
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
              aria-label={`${entry.clip.hook}: engagement ${entry.engagement === null ? "no data" : `${(entry.engagement * 100).toFixed(1)}%`}`}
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
        <div aria-live="polite" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
          <span className="text-[11px] text-muted">
            {postedAgeLabel(selected.clip.posted_at)} · Instagram
          </span>
          <span className="tnum text-[12px] text-soft">
            <OdometerNumber value={selected.views} /> views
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
      ) : null}
    </div>
  );
}
