"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { longDate, postedAgeLabel, timeAgo, clockTime } from "@/lib/format";
import { liveUpdatedAt } from "@/lib/live";
import { engagementTotals, mergeChannels, mergeLiveIntoClips, totalViewsOf } from "@/lib/liveMerge";
import type { ChannelTotals } from "@/lib/overview";
import { aggregateAllPeriods } from "@/lib/periods";
import type { Clip, FunnelSnapshot, JobRun, Platform, Summary, Task } from "@/lib/types";
import { PLATFORMS } from "@/lib/types";
import { useLiveFeed } from "@/lib/useLiveFeed";
import { findMediaForClip, hasPlayablePreview } from "@/lib/media";
import { useMediaManifest } from "@/lib/useMediaManifest";
import { ClipPlayer } from "./ClipPlayer";
import { OdometerNumber } from "./OdometerNumber";
import { FunnelPanel } from "./FunnelPanel";
import { LiveIndicator } from "./LiveIndicator";
import { PeriodStats } from "./PeriodStats";
import { SummaryCard } from "./SummaryCard";
import { TaskQueue } from "./TaskQueue";
import { Thumb } from "./Thumb";
import { EmptyState, Label, PageHeader, SectionLabel } from "./ui";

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

/** Per-channel views of one clip, exact integers rolling like odometers. */
function channelSplit(clip: Clip): ReactNode {
  const parts = PLATFORMS.flatMap((platform) => {
    const value = clip.stats[platform].views;
    return value === null
      ? []
      : [
          <Fragment key={platform}>
            {CHANNEL_NOTE[platform]} <OdometerNumber value={value} />
          </Fragment>,
        ];
  });
  return parts.length === 0 ? null : parts.reduce<ReactNode>((acc, part, index) => (
    <>
      {acc}
      {index > 0 ? " · " : null}
      {part}
    </>
  ), null);
}

/** Follower / account totals for a channel, exact integers rolling on update. */
function followersNote(channel: ChannelTotals): ReactNode {
  return (
    <>
      {channel.followers === null ? (
        "followers no data yet"
      ) : (
        <>
          <OdometerNumber value={channel.followers} /> followers
        </>
      )}
      {channel.account_views !== null ? (
        <>
          {" · "}
          <OdometerNumber value={channel.account_views} /> account views
        </>
      ) : null}
      {channel.account_likes !== null ? (
        <>
          {" · "}
          <OdometerNumber value={channel.account_likes} /> account likes
        </>
      ) : null}
    </>
  );
}

function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block animate-pulse rounded-md bg-line/70 ${className}`} />;
}

export type LiveOverviewProps = {
  channels: ChannelTotals[];
  clips: Clip[];
  summaries: Summary[];
  lastRun: JobRun | null;
  jobs: { scheduled: number; running: number; failed: number; hasRunData: boolean };
  stats: { users: number | null; servers: number | null };
  tasks: Task[];
  funnel: FunnelSnapshot[];
};

/** Exact rolling integer, or a dash while there is no data. */
function exactOrDash(value: number | null): ReactNode {
  return value === null ? "—" : <OdometerNumber value={value} />;
}

/**
 * Overview body. Saved (Postgres) numbers render immediately; the live feed
 * polls every 15s and overrides the current totals, followers and per-platform
 * numbers on top of them. Live items are folded into the saved clips
 * (mergeLiveIntoClips), so the day/week/month stats, the daily total, the
 * best hook and the top 3 all include new clips and their latest views.
 */
export function LiveOverview({
  channels,
  clips,
  summaries,
  lastRun,
  jobs,
  stats,
  tasks,
  funnel,
}: LiveOverviewProps) {
  const { feed, status, lastFetchedAt } = useLiveFeed();
  const manifest = useMediaManifest();
  const [playing, setPlaying] = useState<Clip | null>(null);

  const mergedChannels = useMemo(() => mergeChannels(channels, feed), [channels, feed]);
  const totals = useMemo(() => engagementTotals(mergedChannels), [mergedChannels]);
  const { totalViews, hasViews } = useMemo(() => totalViewsOf(mergedChannels), [mergedChannels]);

  const mergedClips = useMemo(() => mergeLiveIntoClips(clips, feed), [clips, feed]);
  const periods = useMemo(() => aggregateAllPeriods(mergedClips, new Date()), [mergedClips]);
  const ranked = useMemo(
    () => [...mergedClips].filter((clip) => clip.views > 0).sort((a, b) => b.views - a.views),
    [mergedClips],
  );
  const best = ranked[0] ?? null;
  const top = ranked.slice(0, 3);
  const todayBucket = periods.day[periods.day.length - 1] ?? null;
  const dailyTotal = todayBucket?.totalViews ?? null;
  const dailyByPlatform = todayBucket?.viewsByPlatform ?? {
    tiktok: null,
    youtube: null,
    instagram: null,
  };

  // Skeleton only until the first poll settles (success or failure).
  const connecting = status === "loading" && feed === null;

  return (
    <div>
      <PageHeader
        title="Overview"
        meta={longDate(new Date().toISOString())}
        action={
          <LiveIndicator status={status} lastFetchedAt={lastFetchedAt} />
        }
      />

      <section className="grid gap-4 lg:grid-cols-[1.12fr_1fr]">
        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Views by channel</Label>
            <span className="label text-[9px]">{connecting ? "connecting" : feed ? "live" : "saved"}</span>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {connecting ? (
              <Skeleton className="h-[52px] w-44 md:h-[64px]" />
            ) : (
              <span className="tnum text-[48px] leading-none tracking-[-0.045em] md:text-[60px]">
                {hasViews ? <OdometerNumber value={totalViews} /> : "no data"}
              </span>
            )}
            <span className="text-[12px] text-muted">total views</span>
          </div>

          <div className="mt-6 border-t border-line pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Label>Daily total views</Label>
              <span className="text-[10px] text-muted">today · Europe/Bucharest</span>
            </div>
            {connecting ? (
              <div className="mt-3">
                <Skeleton className="h-[40px] w-44" />
              </div>
            ) : dailyTotal === null ? (
              <div className="mt-3 text-[20px] leading-none text-muted">no data</div>
            ) : (
              <>
                <div className="mt-3 text-[36px] text-[#f2f2f4] md:text-[40px]">
                  <OdometerNumber value={dailyTotal} />
                </div>
                <div className="tnum mt-2 text-[11px] text-muted">
                  Instagram {exactOrDash(dailyByPlatform.instagram)} · TikTok{" "}
                  {exactOrDash(dailyByPlatform.tiktok)} · YouTube Shorts{" "}
                  {exactOrDash(dailyByPlatform.youtube)}
                </div>
              </>
            )}
          </div>

          <div className="mt-6">
            {mergedChannels.map((channel) => {
              const freshAt = liveUpdatedAt(feed, channel.platform);
              return (
                <div
                  key={channel.platform}
                  className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] text-soft">{CHANNEL_NAME[channel.platform]}</div>
                    <div className="mt-1 text-[10px] leading-snug text-muted">
                      {freshAt ? `live ${clockTime(freshAt)} · ` : "saved history · "}
                      {followersNote(channel)}
                    </div>
                  </div>
                  <div className="text-right">
                    {connecting ? (
                      <Skeleton className="h-5 w-16" />
                    ) : (
                      <div
                        className={`tnum text-[16px] leading-none ${
                          channel.views === null ? "text-[12px] text-muted" : "text-[#f2f2f4]"
                        }`}
                      >
                        {channel.views === null ? "no data" : <OdometerNumber value={channel.views} />}
                      </div>
                    )}
                    <div className="mt-1 text-[10px] text-muted">views</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel p-5 md:p-6">
          <div className="flex items-center justify-between">
            <Label>Best hook</Label>
            {best ? <span className="label text-[9px]">{postedAgeLabel(best.posted_at)}</span> : null}
          </div>

          {best ? (
            <div className="mt-4">
              <div className="overflow-hidden rounded-xl border border-line">
                <Thumb
                  clip={best}
                  media={findMediaForClip(best, manifest)}
                  playable={hasPlayablePreview(best, findMediaForClip(best, manifest))}
                  onPlay={() => setPlaying(best)}
                />
              </div>
              <Link href="/clips" className="group block">
                <p className="mt-4 text-[16px] leading-snug text-[#f2f2f4] group-hover:text-white">
                  {best.hook}
                </p>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="tnum text-[22px] leading-none text-lime">
                    <OdometerNumber value={best.views} />
                  </span>
                  <span className="text-[11px] uppercase tracking-[0.1em] text-muted">views</span>
                  <span className="ml-auto text-[11px] text-muted">{channelSplit(best)}</span>
                </div>
              </Link>
            </div>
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
        <TotalCell label="Likes" value={totals.likes} connecting={connecting} />
        <TotalCell label="Comments" value={totals.comments} connecting={connecting} />
        <TotalCell label="Shares" value={totals.shares} connecting={connecting} />
        <TotalCell label="Saves" value={totals.saves} connecting={connecting} />
      </section>

      <section className="mt-4">
        <FunnelPanel snapshots={funnel} />
      </section>

      <section className="mt-4">
        <PeriodStats periods={periods} />
      </section>

      <section className="mt-8">
        <SectionLabel right={<span className="text-[11px] text-muted">by total views</span>}>
          Top 3 clips
        </SectionLabel>
        {top.length === 0 ? (
          <EmptyState
            title="No clips with views yet"
            hint="Send clip stats to /api/ingest to rank your clips here."
          />
        ) : (
          <ol className="panel divide-y divide-line overflow-hidden">
            {top.map((clip, index) => {
              const media = findMediaForClip(clip, manifest);
              return (
                <li key={clip.id}>
                  <div className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-[#15151a] sm:px-5">
                    <span className="tnum w-6 shrink-0 text-[12px] text-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="hidden w-[104px] shrink-0 overflow-hidden rounded-lg border border-line sm:block">
                      <Thumb
                        clip={clip}
                        media={media}
                        compact
                        playable={hasPlayablePreview(clip, media)}
                        onPlay={() => setPlaying(clip)}
                      />
                    </div>
                    <Link href="/clips" className="min-w-0 flex-1">
                      <p className="truncate text-[14px] text-[#f2f2f4]">{clip.hook}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span>{postedAgeLabel(clip.posted_at)}</span>
                        <span>{channelSplit(clip)}</span>
                      </div>
                    </Link>
                    <div className="shrink-0 text-right">
                      <div className="tnum text-[18px] leading-none text-lime">
                        <OdometerNumber value={clip.views} />
                      </div>
                      <div className="mt-1 text-[10px] uppercase tracking-[0.1em] text-muted">views</div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatusCell label="Jobs scheduled" value={<OdometerNumber value={jobs.scheduled} />} note="Bucharest time" accent />
        <StatusCell
          label="Jobs running"
          value={jobs.hasRunData ? <OdometerNumber value={jobs.running} /> : "—"}
          note={jobs.hasRunData ? "in progress" : "no run data yet"}
        />
        <StatusCell
          label="Jobs failed"
          value={jobs.hasRunData ? <OdometerNumber value={jobs.failed} /> : "—"}
          note={jobs.hasRunData ? "need a look" : "no run data yet"}
        />
        <StatusCell
          label="Pilaris users"
          value={
            stats.users === null ? (
              <span className="text-[16px] text-muted">no data</span>
            ) : (
              <OdometerNumber value={stats.users} />
            )
          }
          note={stats.users === null ? "no data yet" : "hosted players"}
        />
        <StatusCell
          label="Servers"
          value={
            stats.servers === null ? (
              <span className="text-[16px] text-muted">no data</span>
            ) : (
              <OdometerNumber value={stats.servers} />
            )
          }
          note={stats.servers === null ? "no data yet" : "live worlds"}
        />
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

      {playing ? (
        <ClipPlayer clip={playing} media={findMediaForClip(playing, manifest)} onClose={() => setPlaying(null)} />
      ) : null}
    </div>
  );
}

function TotalCell({
  label,
  value,
  connecting,
}: {
  label: string;
  value: number | null;
  connecting: boolean;
}) {
  return (
    <div className="panel px-4 py-4">
      <div className="label text-[9px]">{label}</div>
      {connecting ? (
        <div className="mt-3">
          <Skeleton className="h-[26px] w-20" />
        </div>
      ) : (
        <div
          className={`tnum mt-3 leading-none ${
            value === null ? "text-[18px] text-muted" : "text-[26px] text-[#f2f2f4]"
          }`}
        >
          {value === null ? "no data" : <OdometerNumber value={value} />}
        </div>
      )}
      <div className="mt-2 text-[11px] text-muted">
        {connecting ? "connecting…" : value === null ? "no data yet" : "all channels"}
      </div>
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
