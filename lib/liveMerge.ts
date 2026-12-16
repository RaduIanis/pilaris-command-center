import { bucharestDay } from "./periods";
import { parseBucharestWall, parseDurationLabel, parseTikTokDate } from "./liveDates";
import { isPlausibleYoutubeId, liveInstagramAccount, livePlatformSums, type LiveFeed } from "./live";
import type { ChannelTotals } from "./overview";
import { emptyStats, type Clip, type Platform } from "./types";

/**
 * Merging the live feed over the saved (Postgres) overview numbers.
 * Precedence, per field: live value when the feed reports it, otherwise the
 * saved value. Postgres rows are history and are never rewritten by a merge.
 *
 * - views / likes / comments per channel: live item sums win. Instagram is the
 *   exception: its account-level total_views / total_likes win over the item
 *   sums, because they cover the whole account, not only the listed items.
 * - followers / account_views / account_likes (Instagram): live account fields.
 * - shares / saves: the feed reports neither, so saved values always stand.
 */

export type EngagementTotals = {
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

function firstKnown(...values: Array<number | null>): number | null {
  for (const value of values) {
    if (value !== null) return value;
  }
  return null;
}

export function mergeChannel(channel: ChannelTotals, feed: LiveFeed | null): ChannelTotals {
  if (!feed) return channel;
  const sums = livePlatformSums(feed, channel.platform);
  const isInstagram = channel.platform === "instagram";
  const account = isInstagram ? liveInstagramAccount(feed) : null;

  const views = isInstagram
    ? firstKnown(account?.total_views ?? null, sums.views, channel.views)
    : firstKnown(sums.views, channel.views);
  const likes = isInstagram
    ? firstKnown(account?.total_likes ?? null, sums.likes, channel.likes)
    : firstKnown(sums.likes, channel.likes);
  const comments = firstKnown(sums.comments, channel.comments);
  const followers = account?.followers ?? channel.followers;
  const accountViews = account?.total_views ?? channel.account_views;
  const accountLikes = account?.total_likes ?? channel.account_likes;

  return {
    ...channel,
    views,
    likes,
    comments,
    followers,
    account_views: accountViews,
    account_likes: accountLikes,
    hasData:
      channel.hasData ||
      views !== null ||
      likes !== null ||
      comments !== null ||
      followers !== null,
  };
}

/** Live-over-saved channels, in the same order as the input. */
export function mergeChannels(channels: ChannelTotals[], feed: LiveFeed | null): ChannelTotals[] {
  return channels.map((channel) => mergeChannel(channel, feed));
}

/** Cross-channel totals from (already merged) channels. Null until some channel reports. */
export function engagementTotals(channels: ChannelTotals[]): EngagementTotals {
  const sumOf = (key: "likes" | "comments" | "shares" | "saves"): number | null => {
    let total: number | null = null;
    for (const channel of channels) {
      const value = channel[key];
      if (value !== null) total = (total ?? 0) + value;
    }
    return total;
  };
  return {
    likes: sumOf("likes"),
    comments: sumOf("comments"),
    shares: sumOf("shares"),
    saves: sumOf("saves"),
  };
}

/** Headline total views across channels. hasViews is false only when every channel is empty. */
export function totalViewsOf(channels: ChannelTotals[]): { totalViews: number; hasViews: boolean } {
  const hasViews = channels.some((channel) => channel.views !== null);
  const totalViews = channels.reduce((sum, channel) => sum + (channel.views ?? 0), 0);
  return { totalViews, hasViews };
}

/* ------------------------------------------------------------------ */
/* Live items folded into clips (period stats, daily total, gallery)  */
/* ------------------------------------------------------------------ */

/**
 * One live-feed item, normalised for matching. Instagram and TikTok items
 * carry a post instant; YouTube items do not (dated only via a match, see
 * mergeLiveIntoClips). Matching is by external id first (Instagram `code`,
 * YouTube `id`), then by title/hook text containment. TikTok has no id or
 * link in the feed, so text is its only key.
 */
type LiveEntry = {
  platform: Platform;
  /** Display text: Instagram caption, TikTok title, or YouTube title. */
  text: string;
  tokens: Set<string>;
  /** Post instant (ISO) when the feed reports one, else null. */
  iso: string | null;
  /** Bucharest calendar day (YYYY-MM-DD) when dated, else null. */
  day: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Instagram shortcode or YouTube video id; TikTok items have neither. */
  externalId: string | null;
  /** TikTok duration in seconds, when reported. */
  duration: number | null;
};

/** Minimum token containment for a fuzzy text match to a saved clip. */
const DB_FUZZY_MIN = 0.65;
/** Minimum containment to group an unmatched Instagram/TikTok pair as one creative. */
const GROUP_MIN = 0.85;
/**
 * Minimum containment for an undated YouTube item to adopt a dated item's
 * creative. YouTube titles are short paraphrases of the TikTok/Instagram
 * text ("aternos slept at midnight. pilaris does not." vs "...pilaris never
 * sleeps. free 4 GB..."), so the overlap coefficient tops out around 0.7 for
 * a true twin; 0.6 with the margin and token-overlap guards below keeps
 * true twins merging without guessing ambiguous ones into a day.
 */
const ANCHOR_MIN = 0.6;
/** Minimum shared tokens for a YouTube item to anchor to a dated twin. */
const ANCHOR_MIN_OVERLAP = 4;
/** How far ahead of the second-best anchor the best anchor must be. */
const ANCHOR_MARGIN = 0.15;
/** Same-creative posts land within hours of each other; wider gaps are different creatives. */
const MATCH_TIME_GUARD_MS = 12 * 3_600_000;

function textTokens(text: string | null | undefined): Set<string> {
  if (!text) return new Set();
  const cleaned = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/#[\p{L}\p{N}_]+/gu, " ");
  return new Set(cleaned.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function containment(
  a: Set<string>,
  b: Set<string>,
): { score: number; overlap: number } {
  if (a.size === 0 || b.size === 0) return { score: 0, overlap: 0 };
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  return { score: overlap / Math.min(a.size, b.size), overlap };
}

function stableHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function instagramUrl(code: string): string {
  return `https://www.instagram.com/reel/${code}/`;
}

function youtubeUrl(id: string): string | null {
  return isPlausibleYoutubeId(id) ? `https://www.youtube.com/shorts/${id}` : null;
}

function canonicalUrl(entry: LiveEntry): string | null {
  if (!entry.externalId) return null;
  if (entry.platform === "instagram") return instagramUrl(entry.externalId);
  if (entry.platform === "youtube") return youtubeUrl(entry.externalId);
  return null;
}

function liveEntries(feed: LiveFeed, reference: Date): LiveEntry[] {
  const entries: LiveEntry[] = [];
  for (const item of feed.instagram?.items ?? []) {
    let iso: string | null = null;
    let day: string | null = null;
    if (item.taken_at) {
      const date = new Date(item.taken_at);
      if (!Number.isNaN(date.getTime())) {
        iso = date.toISOString();
        day = bucharestDay(iso);
      }
    }
    if (iso === null) {
      const local = parseBucharestWall(item.local);
      if (local) {
        iso = local.iso;
        day = local.day;
      }
    }
    const text = item.caption ?? "";
    if (!text.trim() && !item.code) continue;
    entries.push({
      platform: "instagram",
      text,
      tokens: textTokens(text),
      iso,
      day,
      views: item.views,
      likes: item.likes,
      comments: item.comments,
      externalId: item.code,
      duration: null,
    });
  }
  for (const item of feed.tiktok?.items ?? []) {
    const parsed = parseTikTokDate(item.date, reference);
    const text = item.title ?? "";
    if (!text.trim()) continue;
    entries.push({
      platform: "tiktok",
      text,
      tokens: textTokens(text),
      iso: parsed?.iso ?? null,
      day: parsed?.day ?? null,
      views: item.views,
      likes: item.likes,
      comments: item.comments,
      externalId: null,
      duration: parseDurationLabel(item.dur),
    });
  }
  for (const item of feed.youtube?.items ?? []) {
    const text = item.title ?? "";
    if (!text.trim() && !item.id) continue;
    entries.push({
      platform: "youtube",
      text,
      tokens: textTokens(text),
      iso: null,
      day: null,
      views: item.views,
      likes: item.likes,
      comments: null, // the feed reports no YouTube comments
      externalId: item.id,
      duration: null,
    });
  }
  return entries;
}

function knownSum(values: Array<number | null>): number | null {
  let total: number | null = null;
  for (const value of values) {
    if (value !== null) total = (total ?? 0) + value;
  }
  return total;
}

function applyEntryToClip(clip: Clip, entry: LiveEntry): Clip {
  const stats = {
    tiktok: { ...clip.stats.tiktok },
    youtube: { ...clip.stats.youtube },
    instagram: { ...clip.stats.instagram },
  };
  const metric = stats[entry.platform];
  if (entry.views !== null) metric.views = entry.views;
  if (entry.likes !== null) metric.likes = entry.likes;
  if (entry.comments !== null) metric.comments = entry.comments;

  const url = canonicalUrl(entry);
  const views = knownSum([stats.tiktok.views, stats.youtube.views, stats.instagram.views]);
  const likes = knownSum([stats.tiktok.likes, stats.youtube.likes, stats.instagram.likes]);
  const comments = knownSum([stats.tiktok.comments, stats.youtube.comments, stats.instagram.comments]);
  return {
    ...clip,
    stats,
    url: clip.url ?? url,
    video_embed_url: clip.video_embed_url ?? url,
    views: views ?? clip.views,
    likes: likes ?? clip.likes,
    comments: comments ?? clip.comments,
  };
}

function syntheticClip(entries: LiveEntry[]): Clip {
  const byPlatform = (platform: Platform): LiveEntry | undefined =>
    entries.find((entry) => entry.platform === platform);
  const instagram = byPlatform("instagram");
  const tiktok = byPlatform("tiktok");
  const youtube = byPlatform("youtube");

  const dated = entries.filter((entry) => entry.iso !== null);
  dated.sort((a, b) => (a.iso as string).localeCompare(b.iso as string));
  const postedAt = dated[0]?.iso ?? "";

  const stats = emptyStats();
  for (const entry of entries) {
    const metric = stats[entry.platform];
    if (entry.views !== null) metric.views = entry.views;
    if (entry.likes !== null) metric.likes = entry.likes;
    if (entry.comments !== null) metric.comments = entry.comments;
  }

  const hashSource = [...(tiktok?.tokens ?? youtube?.tokens ?? instagram?.tokens ?? [])].sort().join(" ");
  const firstEntry = tiktok ?? youtube ?? instagram ?? entries[0];
  const id = instagram?.externalId
    ? `live-ig-${instagram.externalId}`
    : youtube?.externalId
      ? `live-yt-${youtube.externalId}`
      : firstEntry?.platform === "youtube"
        ? // YouTube item whose title arrived in the id field (no usable video
          // id): hash its words so two such items never collide into one card.
          `live-yt-${stableHash(`${hashSource}|${youtube?.day ?? postedAt}|${youtube?.views ?? ""}`)}`
        : firstEntry?.platform === "instagram"
          ? `live-ig-${stableHash(`${hashSource}|${instagram?.day ?? postedAt}|${instagram?.views ?? ""}`)}`
          : `live-tt-${stableHash(`${hashSource}|${tiktok?.day ?? postedAt}|${tiktok?.duration ?? ""}`)}`;
  const url =
    (youtube?.externalId ? youtubeUrl(youtube.externalId) : null) ??
    (instagram?.externalId ? instagramUrl(instagram.externalId) : null);

  return {
    id,
    platform: instagram ? "instagram" : tiktok ? "tiktok" : "youtube",
    url,
    thumbnail_url: null,
    video_url: null,
    video_embed_url: url,
    hook: youtube?.text || tiktok?.text || instagram?.text || "",
    caption: instagram?.text ?? null,
    posted_at: postedAt,
    views: knownSum([stats.tiktok.views, stats.youtube.views, stats.instagram.views]) ?? 0,
    likes: knownSum([stats.tiktok.likes, stats.youtube.likes, stats.instagram.likes]) ?? 0,
    comments: knownSum([stats.tiktok.comments, stats.youtube.comments, stats.instagram.comments]) ?? 0,
    format: null,
    duration: tiktok?.duration ?? null,
    music: null,
    rating: 0,
    wins: 0,
    losses: 0,
    stats,
  };
}

/**
 * Folds the live feed into the saved clips for display: day/week/month
 * aggregation, the daily total, top/best and the gallery all read the result.
 * Saved rows are never mutated and nothing is persisted.
 *
 * - An item matching a saved clip (external id in the clip id/url, else
 *   title/hook text containment with a 12h post-time guard for dated items)
 *   updates that clip's channel numbers; live values win per field. YouTube
 *   items are undated, so an external-id match is their only direct route
 *   to a saved clip: a text-only YouTube match is deferred until dated
 *   twins have had their say, because an undated item fuzzy-matching an old
 *   saved hook (a reused prefix like "aternos: 4 hours queue") would steal
 *   the Short's views onto the wrong clip while its real TikTok twin shows
 *   a dash.
 * - Unmatched Instagram/TikTok items of one creative (near-identical text,
 *   posted within 12h) become one synthetic clip; remaining items become
 *   their own synthetic clips, with stable ids so polls update in place.
 *   TikTok synthetics have no link (the feed has none); Instagram/YouTube
 *   synthetics link to the canonical reel/Shorts URL of their code/id.
 * - YouTube items have no date: they anchor to a confidently matched dated
 *   twin first — a saved clip that received a dated item, a TikTok/Instagram
 *   pair, or even a lone dated TikTok/Instagram item of the same creative
 *   (a clip live on TikTok + Shorts before its Instagram twin lands must
 *   still join up) — and only then, when no dated twin explains it and one
 *   saved clip beats every other by a clear margin, to a saved clip by
 *   text. A YouTube item matching nothing stays undated (posted_at "") —
 *   it still appears in the gallery, but is excluded from day buckets
 *   rather than guessed into one.
 *
 * Matching is one-to-one per (clip, platform): when two live items claim the
 * same slot (the same hook reposted), the closest in time wins and the other
 * becomes its own clip, so no views are lost or double-counted.
 */
export function mergeLiveIntoClips(
  savedClips: Clip[],
  feed: LiveFeed | null,
  now: Date = new Date(),
): Clip[] {
  if (!feed) return savedClips;

  const referenceDate = feed.updated_at ? new Date(feed.updated_at) : now;
  const reference = Number.isNaN(referenceDate.getTime()) ? now : referenceDate;
  const entries = liveEntries(feed, reference);
  if (entries.length === 0) return savedClips;

  const clipTimes = savedClips.map((clip) => new Date(clip.posted_at).getTime());
  const clipHookTokens = savedClips.map((clip) => textTokens(clip.hook));
  const clipCaptionTokens = savedClips.map((clip) => textTokens(clip.caption));

  type Candidate = {
    entry: number;
    clip: number;
    tier: number;
    score: number;
    timeDiffMs: number;
  };
  const candidates: Candidate[] = [];
  entries.forEach((entry, entryIdx) => {
    savedClips.forEach((clip, clipIdx) => {
      const entryMs = entry.iso ? new Date(entry.iso).getTime() : null;
      const clipMs = clipTimes[clipIdx];
      const timeDiffMs =
        entryMs !== null && Number.isFinite(clipMs) ? Math.abs(entryMs - clipMs) : Number.POSITIVE_INFINITY;

      if (
        entry.externalId &&
        (clip.id === entry.externalId ||
          (clip.url?.includes(entry.externalId) ?? false) ||
          (clip.video_embed_url?.includes(entry.externalId) ?? false))
      ) {
        candidates.push({ entry: entryIdx, clip: clipIdx, tier: 0, score: 2, timeDiffMs });
        return;
      }

      // Undated YouTube items never claim a saved clip by text alone here:
      // with no post time to guard on, a reused hook prefix would let them
      // land on an old saved clip instead of their dated TikTok/Instagram
      // twin. They are matched by external id above, anchored to dated
      // twins below, and only fall back to a saved clip in the deferred
      // pass once no dated twin explains them (and unambiguously).
      if (entry.platform === "youtube") return;

      const byHook = containment(entry.tokens, clipHookTokens[clipIdx] ?? new Set());
      const byCaption = containment(entry.tokens, clipCaptionTokens[clipIdx] ?? new Set());
      const best = byHook.score >= byCaption.score ? byHook : byCaption;
      const tier = best.score >= 0.999 ? 1 : best.score >= DB_FUZZY_MIN ? 2 : null;
      if (tier === null) return;
      if (tier === 1 ? best.overlap < 2 : best.overlap < 3) return;
      // Dated items must sit near the clip's post time to claim its slot.
      if (entryMs !== null && !(timeDiffMs <= MATCH_TIME_GUARD_MS)) return;
      candidates.push({ entry: entryIdx, clip: clipIdx, tier, score: best.score, timeDiffMs });
    });
  });

  candidates.sort(
    (a, b) =>
      a.tier - b.tier || b.score - a.score || a.timeDiffMs - b.timeDiffMs || a.entry - b.entry || a.clip - b.clip,
  );

  const entryClip = new Map<number, number>();
  const clipPlatformUsed = new Set<string>();
  for (const candidate of candidates) {
    if (entryClip.has(candidate.entry)) continue;
    const slot = `${candidate.clip}:${entries[candidate.entry]?.platform}`;
    if (clipPlatformUsed.has(slot)) continue;
    entryClip.set(candidate.entry, candidate.clip);
    clipPlatformUsed.add(slot);
  }

  /* Unmatched dated Instagram/TikTok pairs of one creative -> one group. */
  const unmatchedDated = entries
    .map((entry, idx) => ({ entry, idx }))
    .filter(({ entry, idx }) => !entryClip.has(idx) && entry.platform !== "youtube" && entry.iso !== null);
  type PairCandidate = { a: number; b: number; score: number; timeDiffMs: number };
  const pairCandidates: PairCandidate[] = [];
  for (let i = 0; i < unmatchedDated.length; i += 1) {
    for (let j = i + 1; j < unmatchedDated.length; j += 1) {
      const left = unmatchedDated[i] as { entry: LiveEntry; idx: number };
      const right = unmatchedDated[j] as { entry: LiveEntry; idx: number };
      if (left.entry.platform === right.entry.platform) continue;
      const { score } = containment(left.entry.tokens, right.entry.tokens);
      if (score < GROUP_MIN) continue;
      const timeDiffMs = Math.abs(
        new Date(left.entry.iso as string).getTime() - new Date(right.entry.iso as string).getTime(),
      );
      if (timeDiffMs > MATCH_TIME_GUARD_MS) continue;
      pairCandidates.push({ a: left.idx, b: right.idx, score, timeDiffMs });
    }
  }
  pairCandidates.sort((a, b) => b.score - a.score || a.timeDiffMs - b.timeDiffMs || a.a - b.a || a.b - b.b);

  const groups: number[][] = [];
  const grouped = new Set<number>();
  for (const pair of pairCandidates) {
    if (grouped.has(pair.a) || grouped.has(pair.b)) continue;
    grouped.add(pair.a);
    grouped.add(pair.b);
    groups.push([pair.a, pair.b]);
  }

  /* Undated YouTube items adopt a dated twin's clip/group when unambiguous.
   * A lone dated TikTok/Instagram item is an anchor too: when a creative is
   * live on TikTok + Shorts but its Instagram twin has not landed (or did
   * not pair up), its Short must still join the TikTok card instead of
   * showing as a dash there and an undated orphan at the end. */
  type AnchorTarget =
    | { kind: "clip"; clip: number; entryIdxs: number[] }
    | { kind: "group"; group: number[] }
    | { kind: "singleton"; entryIdx: number };
  const anchorEntryIdxs = (target: AnchorTarget): number[] =>
    target.kind === "clip" ? target.entryIdxs : target.kind === "group" ? target.group : [target.entryIdx];
  const anchors: AnchorTarget[] = [];
  savedClips.forEach((_, clipIdx) => {
    const datedIdxs = entries
      .map((entry, idx) => idx)
      .filter((idx) => entryClip.get(idx) === clipIdx && entries[idx]?.iso !== null);
    if (datedIdxs.length > 0) anchors.push({ kind: "clip", clip: clipIdx, entryIdxs: datedIdxs });
  });
  for (const group of groups) anchors.push({ kind: "group", group });
  entries.forEach((entry, idx) => {
    if (entry.platform === "youtube" || entry.iso === null) return;
    if (entryClip.has(idx) || grouped.has(idx)) return;
    anchors.push({ kind: "singleton", entryIdx: idx });
  });

  const youtubeAssigned = new Set<number>();
  const consumedSingletons = new Set<number>();
  entries.forEach((entry, idx) => {
    if (entry.platform !== "youtube" || entryClip.has(idx)) return;
    const scored = anchors.map((target) => {
      let best = 0;
      let bestOverlap = 0;
      let bestEntryIdx = -1;
      for (const targetIdx of anchorEntryIdxs(target)) {
        const hit = containment(entry.tokens, entries[targetIdx]?.tokens ?? new Set());
        if (hit.score > best) {
          best = hit.score;
          bestOverlap = hit.overlap;
          bestEntryIdx = targetIdx;
        }
      }
      return { target, score: best, overlap: bestOverlap, bestEntryIdx };
    });
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    // The margin is measured against the best *different* creative: two
    // anchors whose texts are near-identical (e.g. an unpaired TikTok and
    // Instagram item of one creative) are the same explanation, not rivals.
    let second = 0;
    if (best && best.bestEntryIdx >= 0) {
      const bestTokens = entries[best.bestEntryIdx]?.tokens ?? new Set<string>();
      for (const rival of scored.slice(1)) {
        if (rival.score <= 0) break;
        const rivalTokens =
          rival.bestEntryIdx >= 0 ? (entries[rival.bestEntryIdx]?.tokens ?? new Set<string>()) : new Set<string>();
        if (containment(bestTokens, rivalTokens).score >= GROUP_MIN) continue;
        second = rival.score;
        break;
      }
    }
    if (
      !best ||
      best.score < ANCHOR_MIN ||
      best.overlap < ANCHOR_MIN_OVERLAP ||
      best.score - second < ANCHOR_MARGIN
    )
      return;
    if (best.target.kind === "clip") {
      const slot = `${best.target.clip}:youtube`;
      if (clipPlatformUsed.has(slot)) return;
      clipPlatformUsed.add(slot);
      entryClip.set(idx, best.target.clip);
      youtubeAssigned.add(idx);
    } else if (best.target.kind === "group") {
      if (best.target.group.some((member) => entries[member]?.platform === "youtube")) return;
      best.target.group.push(idx);
      youtubeAssigned.add(idx);
    } else {
      if (consumedSingletons.has(best.target.entryIdx)) return;
      consumedSingletons.add(best.target.entryIdx);
      groups.push([best.target.entryIdx, idx]);
      grouped.add(best.target.entryIdx);
      grouped.add(idx);
      youtubeAssigned.add(idx);
    }
  });

  /* Remaining undated YouTube items may still belong to a saved clip that
   * has no dated feed twin (its TikTok/Instagram items rotated out of the
   * feed). Only an unambiguous winner claims them: the best saved clip
   * must beat the runner-up by the anchor margin, so a reused hook prefix
   * shared by several saved clips never guesses one onto the wrong card. */
  type DeferredCandidate = { entry: number; clip: number; tier: number; score: number };
  const deferred: DeferredCandidate[] = [];
  entries.forEach((entry, idx) => {
    if (entry.platform !== "youtube" || entryClip.has(idx) || youtubeAssigned.has(idx)) return;
    const scoredSaved = savedClips
      .map((_, clipIdx) => {
        const byHook = containment(entry.tokens, clipHookTokens[clipIdx] ?? new Set());
        const byCaption = containment(entry.tokens, clipCaptionTokens[clipIdx] ?? new Set());
        const bestHit = byHook.score >= byCaption.score ? byHook : byCaption;
        return { clipIdx, score: bestHit.score, overlap: bestHit.overlap };
      })
      .filter((hit) => hit.score >= DB_FUZZY_MIN)
      .sort((a, b) => b.score - a.score || a.clipIdx - b.clipIdx);
    const bestHit = scoredSaved[0];
    if (!bestHit) return;
    const tier = bestHit.score >= 0.999 ? 1 : 2;
    if (tier === 1 ? bestHit.overlap < 2 : bestHit.overlap < 3) return;
    if (bestHit.score - (scoredSaved[1]?.score ?? 0) < ANCHOR_MARGIN) return;
    deferred.push({ entry: idx, clip: bestHit.clipIdx, tier, score: bestHit.score });
  });
  deferred.sort((a, b) => a.tier - b.tier || b.score - a.score || a.entry - b.entry || a.clip - b.clip);
  for (const candidate of deferred) {
    if (entryClip.has(candidate.entry) || youtubeAssigned.has(candidate.entry)) continue;
    const slot = `${candidate.clip}:youtube`;
    if (clipPlatformUsed.has(slot)) continue;
    clipPlatformUsed.add(slot);
    entryClip.set(candidate.entry, candidate.clip);
    youtubeAssigned.add(candidate.entry);
  }

  /* Remaining unmatched entries become singleton synthetic clips. */
  entries.forEach((entry, idx) => {
    if (entryClip.has(idx) || youtubeAssigned.has(idx) || grouped.has(idx)) return;
    groups.push([idx]);
    grouped.add(idx);
  });

  const entriesByClip = new Map<number, LiveEntry[]>();
  for (const [entryIdx, clipIdx] of entryClip) {
    const list = entriesByClip.get(clipIdx) ?? [];
    list.push(entries[entryIdx] as LiveEntry);
    entriesByClip.set(clipIdx, list);
  }

  const mergedSaved = savedClips.map((clip, clipIdx) => {
    const assigned = entriesByClip.get(clipIdx);
    if (!assigned || assigned.length === 0) return clip;
    const ordered = [...assigned].sort((a, b) =>
      (a.iso ?? "").localeCompare(b.iso ?? ""),
    );
    return ordered.reduce(applyEntryToClip, clip);
  });

  const synthetics = groups.map((group) =>
    syntheticClip(group.map((idx) => entries[idx] as LiveEntry)),
  );

  return [...mergedSaved, ...synthetics];
}

/**
 * Recent order: newest post first. Clips with a parseable post time sort by
 * it descending; undated clips (a YouTube item matching nothing) keep their
 * relative order at the end instead of pretending to be from 1970. Ties go
 * to the clip id so the order is stable between polls.
 */
export function recentOrder(clips: Clip[]): Clip[] {
  const postedMs = (clip: Clip): number | null => {
    const ms = new Date(clip.posted_at).getTime();
    return Number.isNaN(ms) ? null : ms;
  };
  return [...clips].sort((a, b) => {
    const left = postedMs(a);
    const right = postedMs(b);
    if (left !== null && right !== null && left !== right) return right - left;
    if (left !== null && right === null) return -1;
    if (left === null && right !== null) return 1;
    return a.id.localeCompare(b.id);
  });
}

/** Which platforms contributed live numbers to a merged channel set (for freshness labels). */
export function livePlatforms(feed: LiveFeed | null): Set<Platform> {
  const live = new Set<Platform>();
  if (!feed) return live;
  for (const platform of ["tiktok", "youtube", "instagram"] as const) {
    if (livePlatformSums(feed, platform).items > 0) live.add(platform);
  }
  if (feed.instagram && (feed.instagram.followers !== null || feed.instagram.total_views !== null)) {
    live.add("instagram");
  }
  return live;
}
