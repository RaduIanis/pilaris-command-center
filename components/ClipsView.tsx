"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { Clip, Platform } from "@/lib/types";
import { PLATFORMS, PLATFORM_LABEL } from "@/lib/types";
import { formatCompact, postedAgeLabel } from "@/lib/format";
import { mergeLiveIntoClips } from "@/lib/liveMerge";
import { winRate } from "@/lib/overview";
import { channelRate, clipEngagement, formatRate, hasChannelData } from "@/lib/stats";
import { useLiveFeed } from "@/lib/useLiveFeed";
import { LiveIndicator } from "./LiveIndicator";
import { Thumb } from "./Thumb";
import { ClipPlayer } from "./ClipPlayer";
import { CopyButton } from "./CopyButton";
import { EmptyState, Label, PageHeader, Pill } from "./ui";
import { IconStar } from "./icons";

type SortMode = "views" | "engagement" | "date";
type Mode = "grid" | "arena";

const CHANNEL_LABEL: Record<Platform, string> = {
  tiktok: "TT",
  youtube: "Shorts",
  instagram: "IG",
};

const METRIC_COLS = [
  { key: "views", label: "VIEWS" },
  { key: "likes", label: "LIKES" },
  { key: "comments", label: "COM" },
  { key: "shares", label: "SHARES" },
  { key: "saves", label: "SAVES" },
] as const;

/** True when at least one channel reported views; otherwise the total is "no data", never a fake 0. */
function hasKnownViews(clip: Clip): boolean {
  return PLATFORMS.some((channel) => clip.stats[channel].views !== null);
}

function channelSummary(clip: Clip): string {
  const parts = PLATFORMS.flatMap((channel) => {
    const value = clip.stats[channel].views;
    return value === null ? [] : [`${CHANNEL_LABEL[channel]} ${formatCompact(value)}`];
  });
  return parts.length > 0 ? parts.join(" · ") : "no views yet";
}

function Stars({
  rating,
  onRate,
  size = 15,
}: {
  rating: number;
  onRate?: (value: number) => void;
  size?: number;
}) {
  return (
    <div className="flex items-center gap-[3px]">
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onRate?.(value)}
          aria-label={`Rate ${value} of 5`}
          aria-pressed={rating >= value}
          className={`transition-colors ${rating >= value ? "text-lime" : "text-[#3a3a44] hover:text-muted"} ${
            onRate ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <IconStar filled={rating >= value} size={size} />
        </button>
      ))}
    </div>
  );
}

export function ClipsView({ initialClips }: { initialClips: Clip[] }) {
  const [clips, setClips] = useState<Clip[]>(initialClips);
  // Live feed polls instantly on mount and then every 15s; new clips from
  // TikTok / Shorts / Instagram appear here without a reload, and ratings /
  // arena records on saved clips are preserved through the merge.
  const { feed, status, lastFetchedAt } = useLiveFeed();
  const displayClips = useMemo(() => mergeLiveIntoClips(clips, feed), [clips, feed]);
  const [platform, setPlatform] = useState<"all" | Platform>("all");
  const [sort, setSort] = useState<SortMode>("views");
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("q") ?? "";
  });
  const [mode, setMode] = useState<Mode>("grid");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Clip | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = displayClips.filter((clip) => {
      if (platform !== "all" && !hasChannelData(clip.stats[platform])) return false;
      if (!needle) return true;
      return clip.hook.toLowerCase().includes(needle) || (clip.format ?? "").toLowerCase().includes(needle);
    });
    const postedMs = (clip: Clip) => {
      const ms = new Date(clip.posted_at).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    };
    return filtered.sort((a, b) => {
      if (sort === "views") return b.views - a.views;
      if (sort === "engagement") {
        const left = clipEngagement(a.stats) ?? -1;
        const right = clipEngagement(b.stats) ?? -1;
        return right - left;
      }
      return postedMs(b) - postedMs(a);
    });
  }, [displayClips, platform, sort, query]);

  async function rate(id: string, value: number) {
    const previous = clips.find((clip) => clip.id === id)?.rating ?? 0;
    if (previous === value) return;
    setClips((current) => current.map((clip) => (clip.id === id ? { ...clip, rating: value } : clip)));
    try {
      const response = await fetch(`/api/clips/${encodeURIComponent(id)}/rating`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rating: value }),
      });
      if (!response.ok) throw new Error("rating failed");
    } catch {
      setClips((current) =>
        current.map((clip) => (clip.id === id ? { ...clip, rating: previous } : clip)),
      );
      setError("The rating did not save. Check the connection and try again.");
    }
  }

  const filters: Array<{ key: "all" | Platform; label: string }> = [
    { key: "all", label: "All" },
    ...PLATFORMS.map((platformKey) => ({ key: platformKey, label: PLATFORM_LABEL[platformKey] })),
  ];

  const sortOptions: Array<{ key: SortMode; label: string }> = [
    { key: "views", label: "Views" },
    { key: "engagement", label: "Engagement" },
    { key: "date", label: "Recent" },
  ];

  return (
    <div>
      <PageHeader
        title="Clips"
        meta={`${displayClips.length} clips · all channels`}
        action={
          <span className="flex items-center gap-3">
            <LiveIndicator status={status} lastFetchedAt={lastFetchedAt} />
            <button
              type="button"
              onClick={() => setMode(mode === "grid" ? "arena" : "grid")}
              className={`rounded-full border px-4 py-2 text-[12px] transition-colors ${
                mode === "arena"
                  ? "border-lime/50 bg-[#1a1d12] text-lime"
                  : "border-line text-soft hover:border-[#33333d]"
              }`}
            >
              {mode === "arena" ? "Close arena" : "Open arena"}
            </button>
          </span>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-[#ff8080]/30 px-3 py-2 text-[12px] text-[#ff8080]">
          {error}
        </p>
      ) : null}

      {mode === "arena" ? (
        <Arena clips={clips} setClips={setClips} />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {filters.map((filter) => {
              const active = platform === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setPlatform(filter.key)}
                  className={`rounded-full border px-3 py-[7px] text-[12px] transition-colors ${
                    active
                      ? "border-lime bg-lime text-ink"
                      : "border-line text-muted hover:text-soft"
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
            <div className="ml-auto flex items-center gap-2">
              <span className="label hidden text-[9px] sm:inline">Sort</span>
              {sortOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setSort(option.key)}
                  className={`rounded-full border px-3 py-[7px] text-[12px] transition-colors ${
                    sort === option.key
                      ? "border-[#3a3a44] text-soft"
                      : "border-line text-muted hover:text-soft"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a hook word"
            className="mb-5 w-full rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-[#f2f2f4] placeholder:text-muted/70 focus:border-lime/50 focus:outline-none"
          />

          {visible.length === 0 ? (
            <EmptyState
              title={
                displayClips.length === 0
                  ? "No clips yet"
                  : platform !== "all"
                    ? `No ${PLATFORM_LABEL[platform]} data yet`
                    : "Nothing matches this filter"
              }
              hint={
                displayClips.length === 0
                  ? "Send a clips array to /api/ingest. Each clip needs an id and a hook. Live clips appear here automatically once they are in the feed."
                  : platform !== "all"
                    ? `No clip has ${PLATFORM_LABEL[platform]} numbers yet. Send clips[].stats with platform "${platform === "youtube" ? "shorts" : platform}" to /api/ingest.`
                    : "Clear the search or pick another channel to see the rest of the clips."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((clip) => {
                const engagement = clipEngagement(clip.stats);
                return (
                  <article key={clip.id} className="panel overflow-hidden">
                    <Thumb
                      clip={clip}
                      playable={Boolean(clip.video_url)}
                      onPlay={() => setPlaying(clip)}
                    />
                    <div className="p-4">
                      <p className="line-clamp-2 min-h-[2.6em] text-[14px] leading-snug text-[#f2f2f4]">
                        {clip.hook}
                      </p>

                      <div className="mt-3 flex items-end justify-between gap-3">
                        <div className="flex items-baseline gap-2">
                          <span className="tnum text-[20px] leading-none text-lime">
                            {hasKnownViews(clip) ? (
                              formatCompact(clip.views)
                            ) : (
                              <span className="text-[13px] text-muted">no data</span>
                            )}
                          </span>
                          <span className="text-[10px] uppercase tracking-[0.1em] text-muted">
                            total views
                          </span>
                        </div>
                        <div className="text-right">
                          <div className={`tnum text-[13px] ${engagement === null ? "text-[11px] text-muted" : "text-soft"}`}>
                            {engagement === null ? "no data yet" : formatRate(engagement)}
                          </div>
                          <div className="mt-1 text-[8px] uppercase tracking-[0.14em] text-muted">engagement</div>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-line pt-3">
                        <div className="grid grid-cols-[42px_repeat(6,minmax(0,1fr))] gap-x-1 pb-2 text-right">
                          <span />
                          {METRIC_COLS.map((col) => (
                            <span
                              key={col.key}
                              className="whitespace-nowrap text-[8px] uppercase tracking-[0.04em] text-muted"
                            >
                              {col.label}
                            </span>
                          ))}
                          <span className="text-[8px] uppercase tracking-[0.04em] text-muted">ENG</span>
                        </div>
                        {PLATFORMS.map((channel) => {
                          const metric = clip.stats[channel];
                          const rate = channelRate(metric);
                          return (
                            <div
                              key={channel}
                              className="grid grid-cols-[42px_repeat(6,minmax(0,1fr))] items-center gap-x-1 border-t border-line/70 py-[6px] text-right"
                            >
                              <span className="whitespace-nowrap text-left text-[9px] uppercase tracking-[0.06em] text-muted">
                                {CHANNEL_LABEL[channel]}
                              </span>
                              {METRIC_COLS.map((col) => {
                                const value = metric[col.key];
                                return (
                                  <span
                                    key={col.key}
                                    className={`tnum text-[11px] ${value === null ? "text-[#4a4a55]" : "text-soft"}`}
                                  >
                                    {value === null ? "—" : formatCompact(value)}
                                  </span>
                                );
                              })}
                              <span className={`tnum text-[11px] ${rate === null ? "text-[#4a4a55]" : "text-soft"}`}>
                                {formatRate(rate)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span>{postedAgeLabel(clip.posted_at)}</span>
                        {clip.format ? <span>{clip.format}</span> : null}
                        <span className="tnum">
                          {clip.wins + clip.losses === 0
                            ? "no arena votes yet"
                            : `${clip.wins}W · ${clip.losses}L`}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <CopyButton text={clip.hook} label="Copy hook" />
                        {clip.caption ? <CopyButton text={clip.caption} label="Copy caption" /> : null}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                        {clip.id.startsWith("live-") ? (
                          // Live-only clip (not ingested yet): there is no saved row to rate.
                          <span className="text-[10px] uppercase tracking-[0.1em] text-muted">Live · not saved yet</span>
                        ) : (
                          <>
                            <Stars rating={clip.rating} onRate={(value) => rate(clip.id, value)} />
                            <span className="text-[10px] uppercase tracking-[0.1em] text-muted">
                              {clip.rating > 0 ? `Rated ${clip.rating}` : "Rate"}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {playing ? <ClipPlayer clip={playing} onClose={() => setPlaying(null)} /> : null}
    </div>
  );
}

function Arena({
  clips,
  setClips,
}: {
  clips: Clip[];
  setClips: Dispatch<SetStateAction<Clip[]>>;
}) {
  const [pair, setPair] = useState<[string, string] | null>(() =>
    clips.length >= 2 ? [clips[0].id, clips[1].id] : null,
  );
  const [voting, setVoting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const left = clips.find((clip) => clip.id === pair?.[0]);
  const right = clips.find((clip) => clip.id === pair?.[1]);

  function pickPair(exclude?: [string, string]): [string, string] | null {
    if (clips.length < 2) return null;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const first = clips[Math.floor(Math.random() * clips.length)];
      const second = clips[Math.floor(Math.random() * clips.length)];
      if (!first || !second || first.id === second.id) continue;
      if (exclude && first.id === exclude[0] && second.id === exclude[1]) continue;
      return [first.id, second.id];
    }
    return [clips[0].id, clips[1].id];
  }

  async function vote(winner: Clip, loser: Clip) {
    if (voting) return;
    setVoting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/arena/vote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ winner_id: winner.id, loser_id: loser.id }),
      });
      if (!response.ok) throw new Error("vote failed");
      const data = (await response.json()) as { winner: Clip; loser: Clip };
      setClips((current) =>
        current.map((clip) => {
          if (clip.id === data.winner.id) return data.winner;
          if (clip.id === data.loser.id) return data.loser;
          return clip;
        }),
      );
      setNotice(`Vote saved for ${winner.hook.slice(0, 42)}${winner.hook.length > 42 ? "…" : ""}`);
      window.setTimeout(() => {
        setPair(pickPair([winner.id, loser.id]));
        setVoting(false);
      }, 500);
    } catch {
      setNotice("The vote did not save. Try again.");
      setVoting(false);
    }
  }

  if (!left || !right) {
    return (
      <EmptyState
        title="Arena needs two clips"
        hint="Push at least two clips to /api/ingest, then come back to put them head to head."
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Label>Clip 1 vs Clip 2</Label>
          <p className="mt-2 text-[13px] text-muted">
            Tap the clip that deserves the better score. Every vote is saved.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPair(pickPair(pair ?? undefined))}
          className="rounded-full border border-line px-3 py-[7px] text-[12px] text-muted transition-colors hover:text-soft"
        >
          Skip pair
        </button>
      </div>

      {notice ? <p className="mb-3 text-[12px] text-lime">{notice}</p> : null}

      <div className="grid items-start gap-3 md:grid-cols-2 md:gap-6">
        {[left, right].map((clip, index) => {
          const opponent = index === 0 ? right : left;
          return (
            <button
              key={clip.id}
              type="button"
              disabled={voting}
              onClick={() => vote(clip, opponent)}
              className="panel overflow-hidden text-left transition-colors hover:border-lime/40 disabled:opacity-60"
            >
              <Thumb clip={clip} />
              <div className="p-4">
                <p className="text-[15px] leading-snug text-[#f2f2f4]">{clip.hook}</p>
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="tnum text-[26px] leading-none text-lime">
                      {hasKnownViews(clip) ? (
                        formatCompact(clip.views)
                      ) : (
                        <span className="text-[16px] text-muted">no data</span>
                      )}
                    </div>
                    <div className="label mt-1 text-[9px]">views</div>
                  </div>
                  <div className="text-right">
                    {clip.wins + clip.losses === 0 ? (
                      <div className="text-[11px] text-muted">No votes yet</div>
                    ) : (
                      <>
                        <div className="tnum text-[13px] text-soft">{winRate(clip)}%</div>
                        <div className="label mt-1 text-[9px]">
                          {clip.wins}W · {clip.losses}L
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Pill tone="muted">{channelSummary(left)}</Pill>
        <span className="label text-[9px]">vs</span>
        <Pill tone="muted">{channelSummary(right)}</Pill>
        <span className="ml-auto text-[11px] text-muted">Win rate updates after each tap</span>
      </div>
    </div>
  );
}
