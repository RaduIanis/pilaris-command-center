"use client";

import { Fragment, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { Clip, ClipReview, Platform } from "@/lib/types";
import { PLATFORM_LABEL, PLATFORMS } from "@/lib/types";
import { postedAgeLabel, timeAgo } from "@/lib/format";
import { mergeLiveIntoClips, recentOrder } from "@/lib/liveMerge";
import { winRate } from "@/lib/overview";
import { clipEngagement, clipSummary, hasChannelData, sumChannel } from "@/lib/stats";
import { dashboardLoadState } from "@/lib/loading";
import { useLiveFeed } from "@/lib/useLiveFeed";
import { hasPlayablePreview, resolveMediaForClips, type ResolvedMedia } from "@/lib/media";
import { useMediaManifest } from "@/lib/useMediaManifest";
import { ClipPlayer } from "./ClipPlayer";
import { ClipReviewDrawer, type ReviewDraft } from "./ClipReviewDrawer";
import { CopyButton } from "./CopyButton";
import { LiveIndicator } from "./LiveIndicator";
import { OdometerNumber } from "./OdometerNumber";
import { Stars } from "./Stars";
import { LoadError, SkeletonBar } from "./Skeleton";
import { Thumb } from "./Thumb";
import { EmptyState, Label, PageHeader, Pill } from "./ui";

type SortMode = "views" | "engagement" | "date";
type Mode = "grid" | "arena";

const METRIC_COLS = [
  { key: "views", label: "VIEWS" },
  { key: "likes", label: "LIKES" },
  { key: "comments", label: "COM" },
  { key: "shares", label: "SHARES" },
  { key: "saves", label: "SAVES" },
] as const;

/** Total views of one clip summed over TikTok + Shorts + Instagram. */
function totalViewsOfClip(clip: Clip): number | null {
  return sumChannel(clip.stats, "views");
}

export function ClipsView({ initialClips }: { initialClips: Clip[] }) {
  const [clips, setClips] = useState<Clip[]>(initialClips);
  // Live feed polls instantly on mount and then every 15s; new clips from
  // TikTok / Shorts / Instagram appear here without a reload, and ratings /
  // arena records on saved clips are preserved through the merge.
  const { feed, status, lastFetchedAt, failures, retry } = useLiveFeed();
  const manifest = useMediaManifest();
  // Until the first live fetch lands, only skeleton shapes render — no
  // saved-clip numbers, zeros or placeholders. A genuine failure (no feed
  // after repeated polls) shows the retry state instead of fake numbers.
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
  const displayClips = useMemo(() => mergeLiveIntoClips(clips, feed), [clips, feed]);
  // Per-clip manifest media across the whole gallery: a file stays with the
  // creative it was made for, so a newer clip reusing an old hook prefix
  // never inherits the older clip's preview (see resolveMediaForClips).
  const mediaByClipId = useMemo(() => resolveMediaForClips(displayClips, manifest), [displayClips, manifest]);
  const [platform, setPlatform] = useState<"all" | Platform>("all");
  // Recent (newest first) is the landing order: the newest clip is always
  // the first card, on every platform.
  const [sort, setSort] = useState<SortMode>("date");
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("q") ?? "";
  });
  const [mode, setMode] = useState<Mode>("grid");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Clip | null>(null);
  const [reviewing, setReviewing] = useState<Clip | null>(null);
  const [reviews, setReviews] = useState<Record<string, ClipReview>>({});

  // Saved per-clip reviews (keyed by saved clip id or stable live id), so
  // stars and the drawer reopen with the owner's scores already filled in.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/clips/reviews?limit=200", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { reviews?: ClipReview[] };
        if (cancelled || !Array.isArray(data.reviews)) return;
        setReviews(Object.fromEntries(data.reviews.map((review) => [review.clip_key, review])));
      } catch {
        /* stars still work; the drawer just starts blank */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = displayClips.filter((clip) => {
      if (platform !== "all" && !hasChannelData(clip.stats[platform])) return false;
      if (!needle) return true;
      return clip.hook.toLowerCase().includes(needle) || (clip.format ?? "").toLowerCase().includes(needle);
    });
    if (sort === "date") return recentOrder(filtered);
    return [...filtered].sort((a, b) => {
      if (sort === "views") {
        const left = totalViewsOfClip(a) ?? -1;
        const right = totalViewsOfClip(b) ?? -1;
        return right - left;
      }
      const left = clipEngagement(a.stats) ?? -1;
      const right = clipEngagement(b.stats) ?? -1;
      return right - left;
    });
  }, [displayClips, platform, sort, query]);

  function reviewSnapshot(clip: Clip) {
    return {
      title: clip.hook,
      platform: clip.platform,
      platforms: PLATFORMS.filter((channel) => hasChannelData(clip.stats[channel])),
      posted_at: clip.posted_at || null,
    };
  }

  /** Quick overall star on the card: saves through the review endpoint so
   * live-only clips keep their rating too, without wiping categories/note. */
  async function rate(clip: Clip, value: number) {
    const previousReview = reviews[clip.id] ?? null;
    const previousRating = clips.find((entry) => entry.id === clip.id)?.rating ?? 0;
    if ((previousReview?.overall_score ?? previousRating) === value) return;
    const optimistic: ClipReview = {
      clip_key: clip.id,
      clip_id: clip.id,
      title: clip.hook,
      platform: clip.platform,
      platforms: PLATFORMS.filter((channel) => hasChannelData(clip.stats[channel])),
      posted_at: clip.posted_at || null,
      hook_score: previousReview?.hook_score ?? null,
      sound_score: previousReview?.sound_score ?? null,
      visuals_score: previousReview?.visuals_score ?? null,
      text_score: previousReview?.text_score ?? null,
      pacing_score: previousReview?.pacing_score ?? null,
      overall_score: value,
      note: previousReview?.note ?? "",
      created_at: previousReview?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setReviews((current) => ({ ...current, [clip.id]: optimistic }));
    setClips((current) => current.map((entry) => (entry.id === clip.id ? { ...entry, rating: value } : entry)));
    try {
      const response = await fetch(`/api/clips/${encodeURIComponent(clip.id)}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ overall: value, ...reviewSnapshot(clip) }),
      });
      if (!response.ok) throw new Error("rating failed");
      const data = (await response.json()) as { review: ClipReview };
      setReviews((current) => ({ ...current, [clip.id]: data.review }));
    } catch {
      setReviews((current) => {
        const next = { ...current };
        if (previousReview) next[clip.id] = previousReview;
        else delete next[clip.id];
        return next;
      });
      setClips((current) =>
        current.map((entry) => (entry.id === clip.id ? { ...entry, rating: previousRating } : entry)),
      );
      setError("The rating did not save. Check the connection and try again.");
    }
  }

  /** Full drawer save: category stars + overall + note, one review per clip. */
  async function saveReview(clip: Clip, draft: ReviewDraft): Promise<ClipReview> {
    const response = await fetch(`/api/clips/${encodeURIComponent(clip.id)}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        hook: draft.hook || null,
        sound: draft.sound || null,
        visuals: draft.visuals || null,
        text: draft.text || null,
        pacing: draft.pacing || null,
        ...(draft.overall > 0 ? { overall: draft.overall } : {}),
        note: draft.note,
        ...reviewSnapshot(clip),
      }),
    });
    if (!response.ok) throw new Error("review failed");
    const data = (await response.json()) as { review: ClipReview };
    setReviews((current) => ({ ...current, [clip.id]: data.review }));
    if (data.review.overall_score !== null) {
      const overall = data.review.overall_score;
      setClips((current) => current.map((entry) => (entry.id === clip.id ? { ...entry, rating: overall } : entry)));
    }
    return data.review;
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
        meta={
          loadState === "ready" ? (
            <>
              <OdometerNumber value={displayClips.length} /> clips · all channels
            </>
          ) : (
            <SkeletonBar className="h-[11px] w-[8.5rem]" />
          )
        }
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

      {loadState === "loading" ? (
        <ClipsSkeleton />
      ) : loadState === "error" ? (
        <LoadError onRetry={() => void handleRetry()} />
      ) : mode === "arena" ? (
        <Arena clips={clips} setClips={setClips} mediaByClipId={mediaByClipId} />
      ) : (
        <div className="data-fade-in">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {filters.map((filter) => {
              const active = platform === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  aria-pressed={active}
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
                  aria-pressed={sort === option.key}
                  onClick={() => setSort(option.key)}
                  className={`rounded-full border px-3 py-[7px] text-[12px] transition-colors ${
                    sort === option.key
                      ? "border-lime bg-lime text-ink"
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
                    : "Nothing matches"
              }
              hint={
                displayClips.length === 0
                  ? "Live clips appear here automatically."
                  : platform !== "all"
                    ? `No clip has ${PLATFORM_LABEL[platform]} numbers yet.`
                    : "Clear the search to see all clips."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((clip) => {
                const summary = clipSummary(clip.stats);
                const engagement = summary.engagement;
                const media = mediaByClipId.get(clip.id) ?? null;
                return (
                  <article key={clip.id} className="panel overflow-hidden">
                    <Thumb
                      clip={clip}
                      media={media}
                      className="aspect-[4/5]"
                      playable={hasPlayablePreview(clip, media)}
                      onPlay={() => setPlaying(clip)}
                    />
                    <div className="p-4">
                      <p className="line-clamp-2 min-h-[2.6em] text-[14px] leading-snug text-[#f2f2f4]">
                        {clip.hook}
                      </p>

                      <div className="mt-3 flex items-end justify-between gap-3">
                        <div className="flex items-baseline gap-2">
                          <span className="tnum text-[20px] leading-none text-lime">
                            {summary.totalViews !== null ? (
                              <OdometerNumber value={summary.totalViews} />
                            ) : (
                              <span className="text-[13px] text-muted">no data</span>
                            )}
                          </span>
                          <span className="text-[10px] uppercase tracking-[0.1em] text-muted">total views</span>
                        </div>
                        <div className="text-right">
                          <div className={`tnum text-[13px] ${engagement === null ? "text-[11px] text-muted" : "text-soft"}`}>
                            {engagement === null ? (
                              "no data yet"
                            ) : (
                              <OdometerNumber value={engagement * 100} decimals={1} suffix="%" />
                            )}
                          </div>
                          <div className="mt-1 text-[8px] uppercase tracking-[0.14em] text-muted">engagement</div>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-line pt-3" aria-label={`TikTok, YouTube Shorts and Instagram stats for ${clip.hook}`}>
                        <div className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] gap-x-1 pb-2 text-right">
                          <span className="text-left text-[8px] uppercase tracking-[0.04em] text-muted">Platform</span>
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
                        {summary.rows.map((row) => (
                          <div
                            key={row.platform}
                            className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] items-center gap-x-1 border-t border-line/70 py-[6px] text-right"
                            aria-label={`${row.label} stats`}
                          >
                            <span
                              className="inline-flex w-fit items-center rounded-full border border-line bg-ink px-1.5 py-[2px] text-left text-[8px] font-medium uppercase tracking-[0.04em] text-soft"
                              title={row.label}
                            >
                              {row.badge}
                            </span>
                            {METRIC_COLS.map((col) => {
                              const value = row[col.key];
                              return (
                                <span
                                  key={col.key}
                                  className={`tnum text-[11px] ${value === null ? "text-[#4a4a55]" : "text-soft"}`}
                                >
                                  {value === null ? "—" : <OdometerNumber value={value} />}
                                </span>
                              );
                            })}
                            <span className={`tnum text-[11px] ${row.engagement === null ? "text-[#4a4a55]" : "text-soft"}`}>
                              {row.engagement === null ? "—" : <OdometerNumber value={row.engagement * 100} decimals={1} suffix="%" />}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span>{postedAgeLabel(clip.posted_at)}</span>
                        {clip.format ? <span>{clip.format}</span> : null}
                        {clip.wins + clip.losses > 0 ? (
                          <span className="tnum">
                            <OdometerNumber value={clip.wins} />W · <OdometerNumber value={clip.losses} />L
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <CopyButton text={clip.hook} label="Copy hook" />
                        {clip.caption ? <CopyButton text={clip.caption} label="Copy caption" /> : null}
                      </div>

                      {reviews[clip.id]?.note ? (
                        <p className="mt-3 line-clamp-2 rounded-lg border border-line bg-ink px-3 py-2 text-[11px] leading-snug text-muted">
                          “{reviews[clip.id]?.note}”
                        </p>
                      ) : null}

                      <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                        <div className="flex items-center gap-2">
                          <Stars
                            label="Overall"
                            rating={reviews[clip.id]?.overall_score ?? clip.rating}
                            onRate={(value) => void rate(clip, value)}
                          />
                          <span className="text-[10px] uppercase tracking-[0.1em] text-muted">
                            {(reviews[clip.id]?.overall_score ?? clip.rating) > 0
                              ? `Rated ${reviews[clip.id]?.overall_score ?? clip.rating}`
                              : "Rate"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReviewing(clip)}
                          className={`rounded-full border px-3 py-[6px] text-[11px] transition-colors ${
                            reviews[clip.id]
                              ? "border-lime/50 text-lime"
                              : "border-line text-muted hover:text-soft"
                          }`}
                          aria-label={`Review clip: ${clip.hook}`}
                        >
                          {reviews[clip.id] ? "Edit review" : "Review"}
                        </button>
                      </div>
                      {reviews[clip.id] ? (
                        <p className="tnum mt-2 text-[10px] text-muted">
                          Reviewed {timeAgo(reviews[clip.id]?.updated_at ?? "")}
                          {clip.id.startsWith("live-") ? " · live clip" : ""}
                        </p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {playing ? (
        <ClipPlayer clip={playing} media={mediaByClipId.get(playing.id) ?? null} onClose={() => setPlaying(null)} />
      ) : null}
      {reviewing ? (
        <ClipReviewDrawer
          clip={reviewing}
          review={reviews[reviewing.id] ?? null}
          onClose={() => setReviewing(null)}
          onSave={(draft) => saveReview(reviewing, draft)}
        />
      ) : null}
    </div>
  );
}

/**
 * Skeleton clip cards matching the ready grid (thumbnail, title lines,
 * views row, per-platform metric rows) so nothing jumps when data lands.
 * Shapes only — no hooks, numbers or placeholders.
 */
function ClipsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
      aria-label="Loading"
      aria-hidden="true"
    >
      {Array.from({ length: 6 }, (_, cardIndex) => (
        <article key={cardIndex} className="panel overflow-hidden">
          <span className="skeleton-shimmer block aspect-[4/5] w-full rounded-none" />
          <div className="p-4">
            <SkeletonBar className="h-[14px] w-full" />
            <SkeletonBar className="mt-2 h-[14px] w-3/4" />
            <div className="mt-3 flex items-end justify-between gap-3">
              <SkeletonBar className="h-[20px] w-[7rem]" />
              <SkeletonBar className="h-[13px] w-[3rem]" />
            </div>
            <div className="mt-4 border-t border-line pt-3">
              {[0, 1, 2].map((rowIndex) => (
                <SkeletonBar key={rowIndex} className="mt-[6px] h-[11px] w-full first:mt-0" />
              ))}
            </div>
            <SkeletonBar className="mt-3 h-[11px] w-1/2" />
          </div>
        </article>
      ))}
    </div>
  );
}

/** Per-platform views of one clip as exact rolling integers (arena pills). */
function channelSummary(clip: Clip) {
  const parts = clipSummary(clip.stats).rows.flatMap((row) =>
    row.views === null
      ? []
      : [
          <Fragment key={row.platform}>
            {row.badge} <OdometerNumber value={row.views} />
          </Fragment>,
        ],
  );
  if (parts.length === 0) return "no views yet";
  return parts.reduce(
    (acc, part, index) => (
      <>
        {acc}
        {index > 0 ? " · " : null}
        {part}
      </>
    ),
    <></>,
  );
}

function Arena({
  clips,
  setClips,
  mediaByClipId,
}: {
  clips: Clip[];
  setClips: Dispatch<SetStateAction<Clip[]>>;
  mediaByClipId: Map<string, ResolvedMedia>;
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
      <EmptyState title="Arena needs two clips" hint="Come back once there are two clips to compare." />
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Label>Clip 1 vs Clip 2</Label>
          <p className="mt-2 text-[13px] text-muted">Tap the better clip. Votes are saved.</p>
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
              <Thumb clip={clip} media={mediaByClipId.get(clip.id) ?? null} />
              <div className="p-4">
                <p className="text-[15px] leading-snug text-[#f2f2f4]">{clip.hook}</p>
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="tnum text-[26px] leading-none text-lime">
                      {totalViewsOfClip(clip) !== null ? (
                        <OdometerNumber value={totalViewsOfClip(clip) as number} />
                      ) : (
                        <span className="text-[16px] text-muted">no data</span>
                      )}
                    </div>
                    <div className="label mt-1 text-[9px]">total views</div>
                  </div>
                  <div className="text-right">
                    {clip.wins + clip.losses === 0 ? (
                      <div className="text-[11px] text-muted">No votes yet</div>
                    ) : (
                      <>
                        <div className="tnum text-[13px] text-soft">
                          <OdometerNumber value={winRate(clip)} suffix="%" />
                        </div>
                        <div className="label mt-1 text-[9px]">
                          <OdometerNumber value={clip.wins} />W · <OdometerNumber value={clip.losses} />L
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
