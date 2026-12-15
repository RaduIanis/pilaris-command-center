import { describe, expect, it } from "vitest";
import { parseLiveFeed, type LiveFeed } from "../lib/live";
import { mergeLiveIntoClips } from "../lib/liveMerge";
import { aggregatePeriod } from "../lib/periods";
import { bucharestDay } from "../lib/periods";
import type { Clip } from "../lib/types";
import { makeClip } from "./helpers";

// Tuesday 15 Dec 2026, 17:16 in Bucharest — when the real feed below was fetched.
const NOW = new Date("2026-12-15T15:16:59Z");

/**
 * Trimmed copy of the real https://stats.sneaky.cv/live.json fetched on
 * 2026-12-15 (Instagram taken_at ISO + local, TikTok display dates with a
 * narrow no-break space, YouTube id/title/views/likes and no dates).
 */
const REALISH_PAYLOAD = {
  updated_at: "2026-12-15T15:16:59Z",
  instagram: {
    updated_at: "2026-12-15T15:16:59.292642Z",
    followers: 7,
    media_count: 12,
    total_views: 7832,
    total_likes: 99,
    items: [
      { code: "Dg-SPZHsnli", taken_at: "2026-12-15T14:51:52+00:00", local: "2026-12-15 16:51", views: 16, likes: 0, comments: 0, caption: "aternos slept at midnight. pilaris never sleeps. free 4 GB, no queue -> pilaris.pro #minecraft #minecraftserver #aternos" },
      { code: "Dg940n1MHeY", taken_at: "2026-12-15T11:09:46+00:00", local: "2026-12-15 13:09", views: 802, likes: 10, comments: 0, caption: "before school. server already on. no queue, no card. free minecraft hosting at pilaris.pro #minecraft #minecrafthosting" },
      { code: "Dg9lUs-MG5l", taken_at: "2026-12-15T08:19:23+00:00", local: "2026-12-15 10:19", views: 246, likes: 3, comments: 0, caption: "after school. you open your server. it got deleted. free minecraft server that keeps your world 24/7, 4 GB, no queue ->" },
      { code: "Dg8B1vBM_w1", taken_at: "2026-12-14T17:50:05+00:00", local: "2026-12-14 19:50", views: 224, likes: 3, comments: 0, caption: "2 am. they built a base without you. pilaris is up 24/7 - 4 GB free -> pilaris.pro #minecraft #minecraftserver #aternos" },
      { code: "Dg7qV7vsgWq", taken_at: "2026-12-14T14:24:46+00:00", local: "2026-12-14 16:24", views: 176, likes: 1, comments: 0, caption: "9 pm. the boys are on. aternos went to sleep. so they left. pilaris: awake 24/7, 4 gb, free -> pilaris.pro #minecraft #m" },
    ],
  },
  youtube: {
    updated_at: "2026-12-15T15:16:38Z",
    items: [
      { id: "F7JQUyAXVxQ", views: 1238, title: "your server died at 2 am? ours didn't", likes: 11 },
      { id: "I6t45JsM7k0", views: 1153, title: "aternos puts you in a queue. pilaris doesn't.", likes: 14 },
      { id: "Xd1X0kSC7-k", views: 1009, title: "2 am. they built a base without you.", likes: 8 },
      { id: "fcM80sQNApk", views: 687, title: "9 pm. the boys are on. aternos went to sleep.", likes: 5 },
      { id: "l8WTHR9jysM", views: 1083, title: "your free server got deleted after school. pilaris keeps your world.", likes: 1 },
    ],
  },
  tiktok: {
    updated_at: "2026-12-15T15:14:42Z",
    items: [
      { dur: "00:08", title: "aternos slept at midnight. pilaris never sleeps. free 4 GB -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 4:50 PM", views: 5, likes: 1, comments: 0 },
      { dur: "00:08", title: "before school. server already on. free minecraft server, 4 GB, no queue, no card -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 1:11 PM", views: 230, likes: 2, comments: 0 },
      { dur: "00:08", title: "after school. you open your server. it got deleted. free minecraft server that keeps your world 24/7, 4 GB, no queue -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 10:20 AM", views: 225, likes: 1, comments: 0 },
      { dur: "00:08", title: "2 am. they built a base without you. pilaris never sleeps - free 4 GB -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 14, 7:50 PM", views: 702, likes: 5, comments: 0 },
      { dur: "00:08", title: "9 pm. the boys are on. aternos went to sleep. so they left. pilaris: awake 24/7, 4 gb, free -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 14, 4:25 PM", views: 687, likes: 3, comments: 4 },
    ],
  },
};

function feedOf(payload: unknown): LiveFeed {
  return parseLiveFeed(payload);
}

describe("mergeLiveIntoClips with no saved clips (live-only creatives)", () => {
  const feed = feedOf(REALISH_PAYLOAD);
  const merged = mergeLiveIntoClips([], feed, NOW);

  it("shows every feed clip from all three platforms, grouped by creative", () => {
    const sum = (platform: "tiktok" | "youtube" | "instagram") =>
      merged.reduce((total, clip) => total + (clip.stats[platform].views ?? 0), 0);
    expect(sum("instagram")).toBe(16 + 802 + 246 + 224 + 176);
    expect(sum("tiktok")).toBe(5 + 230 + 225 + 702 + 687);
    expect(sum("youtube")).toBe(1238 + 1153 + 1009 + 687 + 1083);

    // The "before school" Dec 15 creative is one clip carrying IG + TT numbers.
    const beforeSchool = merged.find((clip) => clip.id === "live-ig-Dg940n1MHeY");
    expect(beforeSchool?.stats.instagram.views).toBe(802);
    expect(beforeSchool?.stats.tiktok.views).toBe(230);
    expect(beforeSchool?.stats.youtube.views).toBeNull();
    expect(beforeSchool?.url).toBe("https://www.instagram.com/reel/Dg940n1MHeY/");
  });

  it("dates the paraphrased YouTube twin via its TikTok/Instagram creative", () => {
    // No DB row and no shared id: the YouTube title shares its words with the
    // Dec 15 "after school" TikTok/Instagram posts, so it joins that clip.
    const afterSchool = merged.find((clip) => clip.stats.youtube.views === 1083);
    expect(afterSchool?.id).toBe("live-ig-Dg9lUs-MG5l");
    expect(afterSchool?.stats.instagram.views).toBe(246);
    expect(afterSchool?.stats.tiktok.views).toBe(225);
    expect(afterSchool?.url).toBe("https://www.youtube.com/shorts/l8WTHR9jysM");
  });

  it("keeps unmatchable YouTube items visible but undated (never guessed into a day)", () => {
    const orphan = merged.find((clip) => clip.id === "live-yt-I6t45JsM7k0");
    expect(orphan?.stats.youtube.views).toBe(1153);
    expect(orphan?.posted_at).toBe("");
    expect(merged.find((clip) => clip.id === "live-yt-F7JQUyAXVxQ")?.posted_at).toBe("");
  });

  it("puts real numbers into today, this week and this month (the reported bug)", () => {
    const days = aggregatePeriod(merged, "day", NOW);
    const today = days[days.length - 1];
    expect(today?.key).toBe("2026-12-15");
    expect(today?.viewsByPlatform).toEqual({ tiktok: 460, youtube: 1083, instagram: 1064 });
    expect(today?.totalViews).toBe(2607); // daily total: 1064 + 460 + 1083
    expect(today?.clipsPosted).toBe(3);

    const dec14 = days.find((bucket) => bucket.key === "2026-12-14");
    expect(dec14?.viewsByPlatform).toEqual({ tiktok: 1389, youtube: 1696, instagram: 400 });
    expect(dec14?.totalViews).toBe(3485);

    const weeks = aggregatePeriod(merged, "week", NOW);
    const thisWeek = weeks[weeks.length - 1];
    expect(thisWeek?.key).toBe("2026-12-14"); // Monday
    expect(thisWeek?.totalViews).toBe(2607 + 3485);
    expect(thisWeek?.viewsByPlatform).toEqual({ tiktok: 1849, youtube: 2779, instagram: 1464 });

    const months = aggregatePeriod(merged, "month", NOW);
    const december = months[months.length - 1];
    expect(december?.key).toBe("2026-12");
    expect(december?.totalViews).toBe(6092); // undated YouTube items excluded, not invented
  });
});

describe("mergeLiveIntoClips over saved clips", () => {
  const feed = feedOf(REALISH_PAYLOAD);
  const saved: Clip[] = [
    makeClip({
      id: "clip_2026-12-14_1950",
      posted_at: "2026-12-14T17:50:00Z",
      hook: "2 am they built a base without you",
      tiktok: { views: 199 },
      youtube: { views: 232 },
    }),
    makeClip({
      id: "clip_2026-12-12_1945",
      posted_at: "2026-12-12T17:45:00Z",
      hook: "your server died at 2 am? ours didn't",
      tiktok: { views: 680 },
      youtube: { views: 1200 },
    }),
  ];

  it("updates a matched clip's channels from the live items without duplicating it", () => {
    const merged = mergeLiveIntoClips(saved, feed, NOW);
    const dec14 = merged.find((clip) => clip.id === "clip_2026-12-14_1950");
    expect(dec14?.stats.instagram.views).toBe(224);
    expect(dec14?.stats.tiktok.views).toBe(702);
    expect(dec14?.stats.youtube.views).toBe(1009);
    expect(dec14?.views).toBe(224 + 702 + 1009);
    expect(merged.some((clip) => clip.id === "live-ig-Dg8B1vBM_w1")).toBe(false);
    expect(merged.some((clip) => clip.id === "live-yt-Xd1X0kSC7-k")).toBe(false);

    // Exact hook match dates the Dec 12 YouTube item; TikTok stays at the
    // saved number because the feed has no Dec 12 TikTok item.
    const dec12 = merged.find((clip) => clip.id === "clip_2026-12-12_1945");
    expect(dec12?.stats.youtube.views).toBe(1238);
    expect(dec12?.stats.tiktok.views).toBe(680);
  });

  it("never mutates the saved clips", () => {
    mergeLiveIntoClips(saved, feed, NOW);
    expect(saved[0]?.stats.tiktok.views).toBe(199);
    expect(saved[0]?.stats.youtube.views).toBe(232);
    expect(saved[1]?.stats.youtube.views).toBe(1200);
  });

  it("still shows today in full with saved clips present", () => {
    const merged = mergeLiveIntoClips(saved, feed, NOW);
    const days = aggregatePeriod(merged, "day", NOW);
    const today = days[days.length - 1];
    expect(today?.viewsByPlatform).toEqual({ tiktok: 460, youtube: 1083, instagram: 1064 });
    expect(today?.totalViews).toBe(2607);
    const dec12 = days.find((bucket) => bucket.key === "2026-12-12");
    // Dec 12: saved TikTok 680 (no live twin) + live YouTube 1238 matched by hook.
    expect(dec12?.totalViews).toBe(680 + 1238);
  });

  it("matches Instagram by code in the clip url even when the hook is unrelated", () => {
    const savedByUrl: Clip[] = [
      {
        ...makeClip({
          id: "clip_by_url",
          posted_at: "2026-12-15T11:09:46Z",
          hook: "completely different words here",
          instagram: { views: 1 },
        }),
        url: "https://www.instagram.com/reel/Dg940n1MHeY/",
      },
    ];
    const merged = mergeLiveIntoClips(savedByUrl, feed, NOW);
    expect(merged.find((clip) => clip.id === "clip_by_url")?.stats.instagram.views).toBe(802);
    expect(merged.some((clip) => clip.id === "live-ig-Dg940n1MHeY")).toBe(false);
  });

  it("resolves same-hook reposts one-to-one: closest in time wins the slot, no views lost", () => {
    const repostFeed = feedOf({
      updated_at: "2026-12-14T12:00:00Z",
      instagram: {
        items: [
          { code: "AAA111", taken_at: "2026-12-14T08:27:00+00:00", views: 440, likes: 6, comments: 0, caption: "aternos: 4 hours queue. pilaris: you are in. free minecraft server, 4 GB, no ads, no card, online 24/7." },
          { code: "BBB222", taken_at: "2026-12-14T09:16:00+00:00", views: 488, likes: 6, comments: 0, caption: "aternos: 4 hours queue. pilaris: you are in. free minecraft server, 4 GB, no ads, no card. link in bio." },
        ],
      },
    });
    const savedClip = makeClip({
      id: "clip_2026-12-14_1022",
      posted_at: "2026-12-14T08:22:00Z",
      hook: "aternos: 4 hours queue / pilaris: you are in",
      instagram: { views: null },
    });
    const merged = mergeLiveIntoClips([savedClip], repostFeed, new Date("2026-12-14T12:00:00Z"));
    expect(merged.find((clip) => clip.id === "clip_2026-12-14_1022")?.stats.instagram.views).toBe(440);
    expect(merged.find((clip) => clip.id === "live-ig-BBB222")?.stats.instagram.views).toBe(488);

    const day = aggregatePeriod(merged, "day", new Date("2026-12-14T12:00:00Z")).find(
      (bucket) => bucket.key === "2026-12-14",
    );
    expect(day?.viewsByPlatform.instagram).toBe(440 + 488);
  });
});

describe("mergeLiveIntoClips new-clip shapes", () => {
  it("shows a brand-new TikTok clip with no link, dated today, and updates its views in place", () => {
    const item = (views: number) => ({
      updated_at: "2026-12-15T15:16:59Z",
      tiktok: {
        items: [
          { dur: "00:09", title: "brand new clip about dragons and queues", date: "Dec 15, 5:00 PM", views, likes: 3, comments: 1 },
        ],
      },
    });
    const first = mergeLiveIntoClips([], feedOf(item(10)), NOW);
    expect(first).toHaveLength(1);
    const clip = first[0] as Clip;
    expect(clip.url).toBeNull();
    expect(clip.video_embed_url).toBeNull();
    expect(clip.duration).toBe(9);
    expect(clip.stats.tiktok.views).toBe(10);
    expect(bucharestDay(clip.posted_at)).toBe("2026-12-15");

    const second = mergeLiveIntoClips([], feedOf(item(25)), NOW);
    expect(second).toHaveLength(1);
    expect(second[0]?.id).toBe(clip.id);
    expect(second[0]?.stats.tiktok.views).toBe(25);
  });

  it("falls back to the Instagram local wall time when taken_at is unusable", () => {
    const feed = feedOf({
      updated_at: "2026-12-15T15:16:59Z",
      instagram: {
        items: [
          { code: "LOCAL1", taken_at: null, local: "2026-12-15 10:19", views: 42, likes: 1, comments: 0, caption: "local fallback caption" },
        ],
      },
    });
    const merged = mergeLiveIntoClips([], feed, NOW);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe("live-ig-LOCAL1");
    expect(bucharestDay(merged[0]?.posted_at as string)).toBe("2026-12-15");
    const today = aggregatePeriod(merged, "day", NOW).at(-1);
    expect(today?.viewsByPlatform.instagram).toBe(42);
  });

  it("returns the saved clips untouched without a feed or without items", () => {
    const saved = [makeClip({ id: "a", posted_at: "2026-12-15T08:00:00Z", tiktok: { views: 3 } })];
    expect(mergeLiveIntoClips(saved, null, NOW)).toBe(saved);
    expect(mergeLiveIntoClips(saved, feedOf({}), NOW)).toBe(saved);
  });
});
