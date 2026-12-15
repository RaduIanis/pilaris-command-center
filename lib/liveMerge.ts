import { liveInstagramAccount, livePlatformSums, type LiveFeed } from "./live";
import type { ChannelTotals } from "./overview";
import type { Platform } from "./types";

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
