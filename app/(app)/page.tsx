import Link from "next/link";
import { getStore } from "@/lib/store";
import { buildOverview } from "@/lib/overview";
import {
  bucharestToday,
  formatCompact,
  formatDelta,
  longDate,
  shortDate,
  timeAgo,
} from "@/lib/format";
import { PLATFORM_SHORT, PLATFORMS, type Platform } from "@/lib/types";
import { Delta, EmptyState, Label, PageHeader, SectionLabel } from "@/components/ui";
import { Sparkline } from "@/components/Sparkline";
import { SummaryCard } from "@/components/SummaryCard";

export const dynamic = "force-dynamic";

const CHANNEL_NAME: Record<Platform, string> = {
  tiktok: "TikTok",
  youtube: "YouTube",
  instagram: "Instagram",
};

const CHANNEL_NOTE: Record<Platform, string> = {
  tiktok: "TT",
  youtube: "Shorts",
  instagram: "IG",
};

function dayLabel(date: string): string {
  return shortDate(`${date}T12:00:00Z`);
}

export default async function OverviewPage() {
  const store = await getStore();
  const [clips, metrics, crons, summaries, stats, runs] = await Promise.all([
    store.listClips(),
    store.listMetrics(),
    store.listCrons(),
    store.listSummaries(),
    store.getStats(),
    store.listRuns(1),
  ]);

  const data = buildOverview(clips, metrics, crons, summaries, stats, runs.length > 0);
  const anyMetrics = data.series.some((series) => series.hasData);
  const isToday = data.asOf === bucharestToday();
  const totalDelta = formatDelta(data.totalLatest, data.totalPrevious);
  const lastRun = runs[0];

  const headlineLabel = !data.asOf
    ? "Views"
    : isToday
      ? "Views today"
      : `Views · ${dayLabel(data.asOf)}`;
  const compareNote = data.prevDate
    ? `${formatCompact(data.totalPrevious)} on ${isToday && data.prevDate ? "yesterday" : dayLabel(data.prevDate)}`
    : null;

  return (
    <div>
      <PageHeader title="Overview" meta={longDate(new Date().toISOString())} />

      <section className="grid gap-4 lg:grid-cols-[1.12fr_1fr]">
        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>{headlineLabel}</Label>
            {anyMetrics ? <Delta value={totalDelta.text} direction={totalDelta.direction} /> : null}
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="tnum text-[48px] leading-none tracking-[-0.045em] md:text-[60px]">
              {anyMetrics ? formatCompact(data.totalLatest) : "—"}
            </span>
            {compareNote ? (
              <span className="tnum text-[12px] text-muted">{compareNote}</span>
            ) : (
              <span className="text-[12px] text-muted">no daily numbers yet</span>
            )}
          </div>

          <div className="mt-6">
            {data.series.map((series) => {
              const delta = formatDelta(series.latest, series.previous);
              return (
                <div
                  key={series.platform}
                  className="flex items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                >
                  <div className="w-[78px] shrink-0">
                    <div className="whitespace-nowrap text-[13px] text-soft">
                      {CHANNEL_NAME[series.platform]}
                    </div>
                    <div className="label mt-1 text-[9px]">{CHANNEL_NOTE[series.platform]}</div>
                  </div>
                  {series.hasData ? (
                    <>
                      <Sparkline values={series.values} />
                      <div className="ml-auto text-right">
                        <div className="tnum text-[15px]">{formatCompact(series.latest)}</div>
                        <div className="mt-1">
                          <Delta value={delta.text} direction={delta.direction} />
                        </div>
                      </div>
                    </>
                  ) : (
                    <span className="ml-auto text-[12px] text-muted">no data yet</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Best of the last 48h</Label>
            {data.best ? (
              <span className="label text-[9px]">{timeAgo(data.best.posted_at)}</span>
            ) : null}
          </div>

          {data.best ? (
            <Link href="/clips" className="group mt-4 block">
              <div className="overflow-hidden rounded-xl border border-line">
                {data.best.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.best.thumbnail_url}
                    alt=""
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/9] items-center justify-center bg-[#0e0e12]">
                    <span className="label text-[10px]">No thumbnail</span>
                  </div>
                )}
              </div>
              <p className="mt-4 text-[16px] leading-snug text-[#f2f2f4] group-hover:text-white">
                {data.best.hook}
              </p>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="tnum text-[22px] leading-none text-lime">
                  {formatCompact(data.best.views)}
                </span>
                <span className="text-[11px] uppercase tracking-[0.1em] text-muted">views</span>
                <span className="ml-auto text-[11px] text-muted">
                  {PLATFORMS.filter((platform) => data.best?.views_by_platform[platform] !== null)
                    .map((platform) => PLATFORM_SHORT[platform])
                    .join(" + ")}
                </span>
              </div>
            </Link>
          ) : (
            <div className="mt-4">
              <EmptyState
                title="No clips in the last 48 hours"
                hint="Push a clip with posted_at inside the last two days to /api/ingest, or open the Clips tab for the full archive."
              />
            </div>
          )}
        </div>
      </section>

      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatusCell
          label="Jobs scheduled"
          value={String(data.jobs.scheduled)}
          note="Bucharest time"
          accent
        />
        <StatusCell
          label="Jobs running"
          value={data.jobs.hasRunData ? String(data.jobs.running) : "—"}
          note={data.jobs.hasRunData ? "in progress" : "no run data yet"}
        />
        <StatusCell
          label="Jobs failed"
          value={data.jobs.hasRunData ? String(data.jobs.failed) : "—"}
          note={data.jobs.hasRunData ? "need a look" : "no run data yet"}
        />
        <StatusCell label="Pilaris users" value={formatCompact(data.stats.users)} note="hosted players" />
        <StatusCell label="Servers" value={String(data.stats.servers)} note="live worlds" />
      </section>

      <section className="mt-8">
        <SectionLabel
          right={
            lastRun ? (
              <span className="text-[11px] text-muted">Last job run {timeAgo(lastRun.ran_at)}</span>
            ) : (
              <span className="text-[11px] text-muted">No job runs recorded yet</span>
            )
          }
        >
          The day in words
        </SectionLabel>
        <SummaryCard summaries={summaries} />
      </section>
    </div>
  );
}

function StatusCell({
  label,
  value,
  note,
  accent = false,
}: {
  label: string;
  value: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className="panel px-4 py-4">
      <div className="label text-[9px]">{label}</div>
      <div className={`tnum mt-3 text-[26px] leading-none ${accent ? "text-lime" : "text-[#f2f2f4]"}`}>
        {value}
      </div>
      <div className="mt-2 text-[11px] text-muted">{note}</div>
    </div>
  );
}
