"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { longDate } from "@/lib/format";
import { parseBucharestWall } from "@/lib/liveDates";
import { engagementTotals, mergeChannels, mergeLiveIntoClips, totalViewsOf } from "@/lib/liveMerge";
import type { ChannelTotals } from "@/lib/overview";
import { dailyPlatformSeries, topClips, type TopClipEntry } from "@/lib/chartData";
import { formatMetricValue, PLATFORM_BADGE } from "@/lib/stats";
import {
  PLATFORM_LABEL,
  PLATFORMS,
  type Clip,
  type ConsoleSnapshot,
  type DiscordSnapshot,
  type FunnelSnapshot,
  type JobRun,
} from "@/lib/types";
import { consoleUpdatedLabel, resolveConsoleDisplay } from "@/lib/console";
import { ConsolePanel } from "./ConsolePanel";
import { DiscordPanel } from "./DiscordPanel";
import { dashboardLoadState } from "@/lib/loading";
import { useLiveFeed } from "@/lib/useLiveFeed";
import { hasPlayablePreview, resolveMediaForClips, type ResolvedMedia } from "@/lib/media";
import { useMediaManifest } from "@/lib/useMediaManifest";
import { EngagementBars, ViewsChartPanel } from "./Charts";
import { ClipPlayer } from "./ClipPlayer";
import { LiveIndicator } from "./LiveIndicator";
import { OdometerNumber } from "./OdometerNumber";
import { PostingTimeline } from "./PostingTimeline";
import { LoadError, SkeletonBar } from "./Skeleton";
import { Thumb } from "./Thumb";
import { EmptyState, Label, PageHeader } from "./ui";
import type { SlotEvent } from "@/lib/schedule";

export type LiveOverviewProps = {
  channels: ChannelTotals[];
  clips: Clip[];
  stats: {
    users: number | null;
    servers: number | null;
    players?: number | null;
    updated_at?: string;
  };
  funnel: FunnelSnapshot[];
  runs: JobRun[];
  consoleSnapshot?: ConsoleSnapshot | null;
  consoleHistory?: ConsoleSnapshot[];
  discord?: DiscordSnapshot | null;
};

/**
 * Overview body, graph-first: the posting timeline, an exact-number KPI
 * strip (total views across TikTok + YouTube Shorts + Instagram, with the
 * per-platform breakdown), an interactive all-platform views chart
 * (grouped daily bars / stacked cumulative area), the best clip overall
 * and engagement bars for the top clips. Until the first live fetch lands
 * only skeleton shapes render — no saved numbers, zeros or placeholders.
 * The live feed then polls every 15s and overrides channels and clips.
 */
export function LiveOverview({
  channels,
  clips,
  stats,
  runs,
  consoleSnapshot = null,
  consoleHistory = [],
  discord = null,
}: LiveOverviewProps) {
  const consoleDisplay = useMemo(
    () =>
      resolveConsoleDisplay(
        {
          users: stats.users,
          servers: stats.servers,
          players: stats.players ?? null,
          updated_at: stats.updated_at ?? consoleSnapshot?.updated_at ?? new Date(0).toISOString(),
        },
        consoleSnapshot,
      ),
    [stats, consoleSnapshot],
  );
  const { feed, status, lastFetchedAt, failures, retry } = useLiveFeed();
  const manifest = useMediaManifest();
  const [playing, setPlaying] = useState<Clip | null>(null);
  const [retrying, setRetrying] = useState(false);
  const loadState = retrying
    ? "loading"
    : dashboardLoadState({ hasFeed: feed !== null, failures, lastFetchedAt });

  async function handleRetry() {
    setRetrying(true);
    try {
      await retry();
    } finally {
      setRetrying(false);
    }
  }

  const mergedChannels = useMemo(() => mergeChannels(channels, feed), [channels, feed]);
  const mergedClips = useMemo(() => mergeLiveIntoClips(clips, feed), [clips, feed]);
  // Same gallery-wide media resolution as the Clips tab: a manifest file
  // stays with its own creative instead of leaking to a newer clip that
  // reuses the same hook prefix (see resolveMediaForClips).
  const mediaByClipId = useMemo(() => resolveMediaForClips(mergedClips, manifest), [mergedClips, manifest]);

  const channelOf = (platform: (typeof PLATFORMS)[number]) =>
    mergedChannels.find((channel) => channel.platform === platform) ?? null;
  const tiktok = channelOf("tiktok");
  const shorts = channelOf("youtube");
  const instagram = channelOf("instagram");
  const { totalViews, hasViews } = useMemo(() => totalViewsOf(mergedChannels), [mergedChannels]);
  const totals = useMemo(() => engagementTotals(mergedChannels), [mergedChannels]);

  const dailyPoints = useMemo(() => dailyPlatformSeries(mergedClips, new Date(), 30), [mergedClips]);
  const todayPoint = dailyPoints[dailyPoints.length - 1] ?? null;
  const topEntries = useMemo(() => topClips(mergedClips, 5), [mergedClips]);
  const best = topEntries[0] ?? null;

  // Timeline events: merged clips (saved + live synthetics) plus the raw
  // Instagram feed instants, deduplicated on exact time + hook prefix.
  const slotEvents = useMemo<SlotEvent[]>(() => {
    const seen = new Set<string>();
    const events: SlotEvent[] = [];
    const push = (hook: string, postedAt: string) => {
      if (!hook || !postedAt || Number.isNaN(new Date(postedAt).getTime())) return;
      const key = `${postedAt}|${hook.slice(0, 40).toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      events.push({ hook, posted_at: postedAt });
    };
    for (const clip of mergedClips) push(clip.hook, clip.posted_at);
    for (const item of feed?.instagram?.items ?? []) {
      const at = item.taken_at ?? parseBucharestWall(item.local)?.iso ?? null;
      if (at) push(item.caption ?? item.code ?? "", at);
    }
    return events;
  }, [mergedClips, feed]);

  const kpis: Array<{ label: string; value: number | null; decimals?: number; suffix?: string }> = [
    { label: "Total views", value: hasViews ? totalViews : null },
    { label: "TikTok", value: tiktok?.views ?? null },
    { label: "Shorts", value: shorts?.views ?? null },
    { label: "Instagram", value: instagram?.views ?? null },
    { label: "Today", value: todayPoint?.views ?? null },
    { label: "Likes", value: totals.likes },
    { label: "Users", value: consoleDisplay.users },
    { label: "Servers", value: consoleDisplay.servers },
  ];

  return (
    <div>
      <PageHeader
        title="Overview"
        meta={longDate(new Date().toISOString())}
        action={<LiveIndicator status={status} lastFetchedAt={lastFetchedAt} />}
      />

      {loadState === "loading" ? (
        <OverviewSkeleton />
      ) : loadState === "error" ? (
        <LoadError onRetry={() => void handleRetry()} />
      ) : (
        <div className="data-fade-in">
      <PostingTimeline events={slotEvents} runs={runs} />

      <section aria-label="Key numbers">
        <div className="mt-4 grid grid-cols-4 gap-2 lg:grid-cols-8">
          {kpis.map((kpi) => (
            <div key={kpi.label} className="panel min-w-0 px-2 py-3 md:px-3">
              <div className="label leading-[1.15]" style={{ fontSize: 8, letterSpacing: "0.08em" }}>{kpi.label}</div>
              <div className={`tnum mt-2 truncate leading-none ${kpi.value === null ? "text-[13px] text-muted" : "text-[15px] text-[#f2f2f4] md:text-[17px]"}`}>
                {kpi.value === null ? "—" : <OdometerNumber value={kpi.value} decimals={kpi.decimals ?? 0} suffix={kpi.suffix ?? ""} />}
              </div>
            </div>
          ))}
        </div>
        <p className="tnum mt-2 text-[11px] text-muted">
          Today by platform: TikTok {formatMetricValue(todayPoint?.viewsByPlatform.tiktok ?? null)} · Shorts{" "}
          {formatMetricValue(todayPoint?.viewsByPlatform.youtube ?? null)} · Instagram{" "}
          {formatMetricValue(todayPoint?.viewsByPlatform.instagram ?? null)} · Instagram followers{" "}
          {formatMetricValue(instagram?.followers ?? null)}
        </p>
        <p className="tnum mt-1 text-[11px] text-muted">
          Console: {consoleDisplay.live ? consoleUpdatedLabel(consoleDisplay.updated_at) : "not connected yet — showing saved stats"}
        </p>
      </section>

      <section
        aria-label="Console and Discord"
        className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
      >
        <DiscordPanel discord={discord} />
        <ConsolePanel display={consoleDisplay} history={consoleHistory} />
      </section>

      <section className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <ViewsChartPanel points={dailyPoints} />

        <div className="min-w-0 space-y-4">
          <div className="panel p-5 md:p-6">
            <Label>Best clip</Label>
            {best ? (
              <BestClip entry={best} onPlay={() => setPlaying(best.clip)} media={mediaByClipId.get(best.clip.id) ?? null} />
            ) : (
              <div className="mt-4">
                <EmptyState title="No clip views yet" hint="Clips with TikTok, Shorts or Instagram numbers show up here." />
              </div>
            )}
          </div>

          <div className="panel p-5 md:p-6">
            <Label>Engagement · top clips</Label>
            <div className="mt-4">
              <EngagementBars
                entries={topEntries}
                onPlay={(entry) => setPlaying(entry.clip)}
              />
            </div>
          </div>
        </div>
      </section>
        </div>
      )}

      {playing ? (
        <ClipPlayer clip={playing} media={mediaByClipId.get(playing.id) ?? null} onClose={() => setPlaying(null)} />
      ) : null}
    </div>
  );
}

/**
 * Skeleton shapes matching the ready layout (timeline, KPI strip, chart
 * panel, best clip + engagement panels) so nothing jumps when data lands.
 * Bars only — no numbers, labels-turned-text or cached values.
 */
function OverviewSkeleton() {
  const barHeights = [38, 55, 44, 68, 50, 76, 42, 60, 84, 52, 70, 46, 64, 90, 58, 74, 48, 66, 80, 56];
  const dotLefts = [6, 18, 30, 42, 54, 66, 78, 90];
  return (
    <div aria-busy="true" aria-label="Loading">
      <section className="panel p-5 md:p-6" aria-hidden="true">
        <SkeletonBar className="h-[11px] w-[7rem]" />
        <div className="relative mt-8 h-[64px]">
          <SkeletonBar className="absolute left-0 right-0 top-[30px] h-[3px] rounded-full" />
          {dotLefts.map((left) => (
            <span
              key={left}
              className="skeleton-shimmer absolute top-[26px] h-[11px] w-[11px] rounded-full"
              style={{ left: `${left}%` }}
            />
          ))}
        </div>
        <div className="border-t border-line pt-3">
          <SkeletonBar className="h-[15px] w-[9rem]" />
          <SkeletonBar className="mt-3 h-[11px] w-2/3" />
        </div>
      </section>

      <div className="mt-4 grid grid-cols-4 gap-2 lg:grid-cols-8" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="panel min-w-0 px-2 py-3 md:px-3">
            <SkeletonBar className="h-[8px] w-3/4" />
            <SkeletonBar className="mt-2 h-[15px] w-4/5" />
          </div>
        ))}
      </div>
      <SkeletonBar className="mt-2 h-[11px] w-2/3" />

      <section className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="panel min-w-0 p-5 md:p-6" aria-hidden="true">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <SkeletonBar className="h-[11px] w-[7.5rem]" />
              <SkeletonBar className="mt-2 h-[26px] w-[9rem]" />
            </div>
            <div className="flex gap-2">
              <SkeletonBar className="h-[27px] w-[8.5rem] rounded-full" />
              <SkeletonBar className="h-[27px] w-[6rem] rounded-full" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[0, 1, 2].map((index) => (
              <SkeletonBar key={index} className="h-[25px] w-[5.5rem] rounded-full" />
            ))}
          </div>
          <div className="mt-4 flex h-[128px] items-end gap-[3px] md:h-[150px]">
            {barHeights.map((height, index) => (
              <span
                key={index}
                className="skeleton-shimmer min-w-0 flex-1 rounded-t-[2px]"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
          <SkeletonBar className="mt-3 h-[11px] w-1/2" />
        </div>

        <div className="min-w-0 space-y-4" aria-hidden="true">
          <div className="panel p-5 md:p-6">
            <SkeletonBar className="h-[11px] w-[5rem]" />
            <div className="mt-4 flex gap-4">
              <span className="skeleton-shimmer aspect-[3/4] w-[76px] shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <SkeletonBar className="h-[14px] w-full" />
                <SkeletonBar className="mt-2 h-[14px] w-3/4" />
                <SkeletonBar className="mt-3 h-[22px] w-[7rem]" />
                <SkeletonBar className="mt-2 h-[11px] w-2/3" />
              </div>
            </div>
          </div>

          <div className="panel p-5 md:p-6">
            <SkeletonBar className="h-[11px] w-[8rem]" />
            <div className="mt-4 space-y-2">
              {Array.from({ length: 5 }, (_, index) => (
                <SkeletonBar key={index} className="h-[42px] rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
        aria-hidden="true"
      >
        {[0, 1].map((panel) => (
          <div key={panel} className="panel min-w-0 p-5 md:p-6">
            <div className="flex items-start justify-between gap-3">
              <SkeletonBar className="h-[11px] w-[6rem]" />
              <SkeletonBar className="h-[11px] w-[5rem]" />
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="min-w-0">
                  <SkeletonBar className="h-[8px] w-3/4" />
                  <SkeletonBar className="mt-2 h-[15px] w-4/5" />
                </div>
              ))}
            </div>
            <div className="mt-4 flex h-[128px] items-end gap-[3px]">
              {barHeights.map((height, index) => (
                <span
                  key={index}
                  className="skeleton-shimmer min-w-0 flex-1 rounded-t-[2px]"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
            <SkeletonBar className="mt-3 h-[11px] w-1/2" />
          </div>
        ))}
      </section>
    </div>
  );
}

function BestClip({
  entry,
  media,
  onPlay,
}: {
  entry: TopClipEntry;
  media: ResolvedMedia | null;
  onPlay: () => void;
}) {
  const { clip } = entry;
  const engagement: ReactNode =
    entry.engagement === null ? (
      "—"
    ) : (
      <OdometerNumber value={entry.engagement * 100} decimals={1} suffix="%" />
    );
  return (
    <div className="mt-4 flex gap-4">
      <div className="w-[76px] shrink-0 overflow-hidden rounded-xl border border-line">
        <Thumb clip={clip} media={media} compact className="aspect-[3/4]" playable={hasPlayablePreview(clip, media)} onPlay={onPlay} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-3 text-[14px] leading-snug text-[#f2f2f4]">{clip.hook}</p>
        <div className="tnum mt-3 flex flex-wrap items-baseline gap-x-2">
          <span className="text-[22px] leading-none text-lime">
            <OdometerNumber value={entry.views} />
          </span>
          <span className="text-[10px] uppercase tracking-[0.1em] text-muted">total views</span>
        </div>
        <p className="tnum mt-2 text-[11px] text-muted">
          {PLATFORMS.map((platform, index) => (
            <Fragment key={platform}>
              {index > 0 ? " · " : null}
              {PLATFORM_BADGE[platform]}{" "}
              {entry.viewsByPlatform[platform] === null ? (
                "—"
              ) : (
                <OdometerNumber value={entry.viewsByPlatform[platform] as number} />
              )}
              <span className="sr-only">({PLATFORM_LABEL[platform]})</span>
            </Fragment>
          ))}
        </p>
        <div className="tnum mt-2 text-[12px] text-muted">
          {engagement} engagement
        </div>
        <button
          type="button"
          onClick={onPlay}
          className="mt-3 rounded-full border border-line px-3 py-[6px] text-[11px] text-muted transition-colors hover:border-lime/50 hover:text-lime"
        >
          Play preview
        </button>
      </div>
    </div>
  );
}
