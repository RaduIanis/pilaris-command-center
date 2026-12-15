"use client";

import { useMemo, useState } from "react";
import { formatCompact, formatNumber } from "@/lib/format";
import {
  PERIODS,
  summarizeBuckets,
  type Period,
  type PeriodBucket,
} from "@/lib/periods";
import { PeriodViewsChart } from "./Charts";
import { Label } from "./ui";

const PERIOD_LABEL: Record<Period, string> = { day: "Day", week: "Week", month: "Month" };

const HEADER_CELL = "px-3 py-2 text-right first:text-left";
const BODY_CELL = "tnum px-3 py-2 text-right text-soft first:text-left";

function orNoData(value: number | null, format: (n: number) => string): string {
  return value === null ? "no data" : format(value);
}

/**
 * Day | Week | Month aggregation by post date (Europe/Bucharest) over the
 * saved clips with the live feed folded in (see mergeLiveIntoClips): window
 * totals, per-platform views chart for the last 14 days / 8 weeks / 6 months,
 * and the same grouping as a table. Recomputed on every live poll, so today
 * always shows its real numbers once the feed reports them.
 */
export function PeriodStats({ periods }: { periods: Record<Period, PeriodBucket[]> }) {
  const [period, setPeriod] = useState<Period>("day");
  const buckets = periods[period];
  const summary = useMemo(() => summarizeBuckets(buckets), [buckets]);

  return (
    <div className="panel p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label>Stats by period</Label>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] text-muted">by post date · live merged</span>
          <div
            role="group"
            aria-label="Period"
            className="inline-flex rounded-full border border-line p-1"
          >
            {PERIODS.map((option) => {
              const active = period === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(option)}
                  className={`rounded-full px-3.5 py-[5px] text-[11px] font-medium uppercase tracking-[0.1em] transition-colors ${
                    active
                      ? "bg-lime text-ink"
                      : "text-muted hover:text-soft"
                  }`}
                >
                  {PERIOD_LABEL[option]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <PeriodStat
          label="Total views"
          value={summary.totalViews}
          format={(n) => formatCompact(n)}
        />
        <PeriodStat label="Likes" value={summary.likes} format={(n) => formatCompact(n)} />
        <PeriodStat label="Comments" value={summary.comments} format={(n) => formatCompact(n)} />
        <PeriodStat
          label="Clips posted"
          value={summary.clipsPosted}
          format={(n) => formatNumber(n)}
        />
        <PeriodStat
          label="Avg views / clip"
          value={summary.avgViewsPerClip}
          format={(n) => formatCompact(n)}
        />
      </div>

      <p className="mt-3 text-[12px] text-muted">
        Per platform:{" "}
        <span className="text-soft">
          TikTok {orNoData(summary.viewsByPlatform.tiktok, formatCompact)} · Shorts{" "}
          {orNoData(summary.viewsByPlatform.youtube, formatCompact)} · Instagram{" "}
          {orNoData(summary.viewsByPlatform.instagram, formatCompact)}
        </span>
        {"  ·  "}Best clip:{" "}
        {summary.bestClip ? (
          <span className="text-soft">
            {summary.bestClip.hook} — {formatCompact(summary.bestClip.views)} views
          </span>
        ) : (
          "no data"
        )}
      </p>

      <div className="mt-5">
        <PeriodViewsChart buckets={buckets} />
      </div>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-line text-muted">
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                {PERIOD_LABEL[period]}
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                TikTok
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Shorts
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Instagram
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Total views
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Likes
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Comments
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Clips
              </th>
              <th scope="col" className={`${HEADER_CELL} font-medium uppercase tracking-[0.08em]`}>
                Avg / clip
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => (
              <tr key={bucket.key} className="border-b border-line/60 last:border-b-0">
                <th scope="row" className={`${BODY_CELL} font-normal text-muted`}>
                  {bucket.labelLong}
                </th>
                <td className={BODY_CELL}>{cell(bucket.viewsByPlatform.tiktok)}</td>
                <td className={BODY_CELL}>{cell(bucket.viewsByPlatform.youtube)}</td>
                <td className={BODY_CELL}>{cell(bucket.viewsByPlatform.instagram)}</td>
                <td className={`${BODY_CELL} font-medium text-[#f2f2f4]`}>{cell(bucket.totalViews)}</td>
                <td className={BODY_CELL}>{cell(bucket.likes)}</td>
                <td className={BODY_CELL}>{cell(bucket.comments)}</td>
                <td className={BODY_CELL}>{formatNumber(bucket.clipsPosted)}</td>
                <td className={BODY_CELL}>{cell(bucket.avgViewsPerClip)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function cell(value: number | null): string {
  return value === null ? "—" : formatCompact(value);
}

function PeriodStat({
  label,
  value,
  format,
}: {
  label: string;
  value: number | null;
  format: (n: number) => string;
}) {
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <div className="label text-[9px]">{label}</div>
      <div className="tnum mt-2 text-[20px] leading-none text-[#f2f2f4]">
        {value === null ? <span className="text-[14px] text-muted">no data</span> : format(value)}
      </div>
    </div>
  );
}
