import type { PeriodBucket } from "@/lib/periods";

type Series = { name: string; color: string };

const W = 360;
const H = 150;
const TOP = 8;
const BASELINE = 128;

const LIME = "#d6ff4f";
const SOFT = "#8a8a96";
const DIM = "#4a4a55";

function GroupedBars({
  labels,
  series,
  groups,
  emptyText,
}: {
  labels: string[];
  series: Series[];
  groups: Array<Array<number | null>>;
  emptyText: string;
}) {
  const values = groups.flat().filter((value): value is number => value !== null);
  if (labels.length === 0 || values.length === 0) {
    return <p className="py-6 text-center text-[12px] text-muted">{emptyText}</p>;
  }

  const max = Math.max(...values, 1);
  const height = BASELINE - TOP;
  const groupWidth = W / labels.length;
  const barWidth = Math.max(4, Math.min(10, (groupWidth * 0.62) / series.length));
  const barGap = 2;
  const clusterWidth = series.length * barWidth + (series.length - 1) * barGap;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Bar chart">
        <line x1="0" y1={BASELINE + 0.5} x2={W} y2={BASELINE + 0.5} stroke="#22222a" strokeWidth="1" />
        {labels.map((label, groupIndex) => {
          const startX = groupIndex * groupWidth + (groupWidth - clusterWidth) / 2;
          const row = groups[groupIndex] ?? [];
          return (
            <g key={`${label}-${groupIndex}`}>
              {series.map((entry, seriesIndex) => {
                const value = row[seriesIndex];
                if (value === null || value === undefined) return null;
                const barHeight = Math.max(1.5, (value / max) * height);
                const x = startX + seriesIndex * (barWidth + barGap);
                const y = BASELINE - barHeight;
                return (
                  <rect key={entry.name} x={x} y={y} width={barWidth} height={barHeight} rx="1.5" fill={entry.color}>
                    <title>{`${label} · ${entry.name}: ${value}`}</title>
                  </rect>
                );
              })}
              <text x={groupIndex * groupWidth + groupWidth / 2} y={H - 4} textAnchor="middle" fontSize="9" fill="#6c6c78">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {series.map((entry) => (
          <span key={entry.name} className="flex items-center gap-2 text-[10px] uppercase tracking-[0.1em] text-muted">
            <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Per-platform views for the selected period window
 * (last 14 days / 8 weeks / 6 months). Null buckets render as gaps.
 */
export function PeriodViewsChart({ buckets }: { buckets: PeriodBucket[] }) {
  return (
    <GroupedBars
      labels={buckets.map((bucket) => bucket.label)}
      series={[
        { name: "TT", color: LIME },
        { name: "Shorts", color: SOFT },
        { name: "IG", color: DIM },
      ]}
      groups={buckets.map((bucket) => [
        bucket.viewsByPlatform.tiktok,
        bucket.viewsByPlatform.youtube,
        bucket.viewsByPlatform.instagram,
      ])}
      emptyText="No views data in this window yet."
    />
  );
}
