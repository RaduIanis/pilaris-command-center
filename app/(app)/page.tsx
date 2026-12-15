import Link from "next/link";
import type { ReactNode } from "react";
import { getStore } from "@/lib/store";
import { buildOverview, type ChannelTotals } from "@/lib/overview";
import { formatCompact, longDate, timeAgo } from "@/lib/format";
import { PLATFORMS, type Clip, type Platform } from "@/lib/types";
import { EmptyState, Label, PageHeader, SectionLabel } from "@/components/ui";
import { SummaryCard } from "@/components/SummaryCard";
import { Thumb } from "@/components/Thumb";
import { EngagementChart, ViewsChart } from "@/components/Charts";
import { CountUp } from "@/components/CountUp";
import { TaskQueue } from "@/components/TaskQueue";

export const dynamic = "force-dynamic";

const CHANNEL_NAME: Record<Platform, string> = {
  tiktok: "TikTok",
  youtube: "YouTube Shorts",
  instagram: "Instagram",
};

const CHANNEL_NOTE: Record<Platform, string> = {
  tiktok: "TT",
  youtube: "Shorts",
  instagram: "IG",
};

function channelSplit(clip: Clip): string {
  return PLATFORMS.flatMap((platform) => {
    const value = clip.stats[platform].views;
    return value === null ? [] : [`${CHANNEL_NOTE[platform]} ${formatCompact(value)}`];
  }).join(" · ");
}

function followersNote(channel: ChannelTotals): string {
  const parts: string[] = [];
  parts.push(channel.followers === null ? "followers no data yet" : `${formatCompact(channel.followers)} followers`);
  if (channel.account_views !== null) parts.push(`${formatCompact(channel.account_views)} account views`);
  if (channel.account_likes !== null) parts.push(`${formatCompact(channel.account_likes)} account likes`);
  return parts.join(" · ");
}

export default async function OverviewPage() {
  const store = await getStore();
  const [clips, crons, summaries, stats, runs, accounts, tasks] = await Promise.all([
    store.listClips(),
    store.listCrons(),
    store.listSummaries(),
    store.getStats(),
    store.listRuns(1),
    store.getAccountStats(),
    store.listTasks(20),
  ]);

  const data = buildOverview(clips, crons, summaries, stats, accounts, runs.length > 0);
  const lastRun = runs[0];
  const best = data.top[0] ?? null;

  return (
    <div>
      <PageHeader title="Overview" meta={longDate(new Date().toISOString())} />

      <section className="grid gap-4 lg:grid-cols-[1.12fr_1fr]">
        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Views by channel</Label>
            <span className="label text-[9px]">all clips</span>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="tnum text-[48px] leading-none tracking-[-0.045em] md:text-[60px]">
              {data.hasViews ? <CountUp value={data.totalViews} /> : "—"}
            </span>
            <span className="text-[12px] text-muted">total views</span>
          </div>

          <div className="mt-6">
            {data.channels.map((channel) => (
              <div
                key={channel.platform}
                className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
              >
                <div className="min-w-0">
                  <div className="text-[13px] text-soft">{CHANNEL_NAME[channel.platform]}</div>
                  <div className="mt-1 text-[10px] leading-snug text-muted">{followersNote(channel)}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`tnum text-[16px] leading-none ${
                      channel.views === null ? "text-[12px] text-muted" : "text-[#f2f2f4]"
                    }`}
                  >
                    {channel.views === null ? "no data yet" : <CountUp value={channel.views} />}
                  </div>
                  <div className="mt-1 text-[10px] text-muted">views</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Best hook</Label>
            {best ? <span className="label text-[9px]">{timeAgo(best.posted_at)}</span> : null}
          </div>

          {best ? (
            <Link href="/clips" className="group mt-4 block">
              <div className="overflow-hidden rounded-xl border border-line">
                <Thumb clip={best} />
              </div>
              <p className="mt-4 text-[16px] leading-snug text-[#f2f2f4] group-hover:text-white">
                {best.hook}
              </p>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="tnum text-[22px] leading-none text-lime">
                  {formatCompact(best.views)}
                </span>
                <span className="text-[11px] uppercase tracking-[0.1em] text-muted">views</span>
                <span className="ml-auto text-[11px] text-muted">{channelSplit(best)}</span>
              </div>
            </Link>
          ) : (
            <div className="mt-4">
              <EmptyState
                title="No clips with views yet"
                hint="Push clips with clip stats to /api/ingest and the best hook shows up here."
              />
            </div>
          )}
        </div>
      </section>

      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TotalCell label="Likes" value={data.totals.likes} />
        <TotalCell label="Comments" value={data.totals.comments} />
        <TotalCell label="Shares" value={data.totals.shares} />
        <TotalCell label="Saves" value={data.totals.saves} />
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Views per day</Label>
            <span className="label text-[9px]">by post date</span>
          </div>
          <div className="mt-5">
            <ViewsChart days={data.days} />
          </div>
        </div>
        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Engagement per day</Label>
            <span className="label text-[9px]">likes + comments</span>
          </div>
          <div className="mt-5">
            <EngagementChart days={data.engagementDays} />
          </div>
        </div>
      </section>

      <section className="mt-8">
        <SectionLabel right={<span className="text-[11px] text-muted">by total views</span>}>
          Top 3 clips
        </SectionLabel>
        {data.top.length === 0 ? (
          <EmptyState
            title="No clips with views yet"
            hint="Send clip stats to /api/ingest to rank your clips here."
          />
        ) : (
          <ol className="panel divide-y divide-line overflow-hidden">
            {data.top.map((clip, index) => (
              <li key={clip.id}>
                <Link
                  href="/clips"
                  className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-[#15151a] sm:px-5"
                >
                  <span className="tnum w-6 shrink-0 text-[12px] text-muted">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="hidden w-[104px] shrink-0 overflow-hidden rounded-lg border border-line sm:block">
                    <Thumb clip={clip} compact />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] text-[#f2f2f4]">{clip.hook}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                      <span>{timeAgo(clip.posted_at)}</span>
                      <span>{channelSplit(clip)}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tnum text-[18px] leading-none text-lime">
                      {formatCompact(clip.views)}
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.1em] text-muted">views</div>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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
        <StatusCell label="Pilaris users" value={<CountUp value={data.stats.users} />} note="hosted players" />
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

      <section className="mt-8">
        <TaskQueue initialTasks={tasks} />
      </section>
    </div>
  );
}

function TotalCell({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="panel px-4 py-4">
      <div className="label text-[9px]">{label}</div>
      <div
        className={`tnum mt-3 leading-none ${
          value === null ? "text-[18px] text-muted" : "text-[26px] text-[#f2f2f4]"
        }`}
      >
        {value === null ? "—" : <CountUp value={value} />}
      </div>
      <div className="mt-2 text-[11px] text-muted">{value === null ? "no data yet" : "all channels"}</div>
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
  value: ReactNode;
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
