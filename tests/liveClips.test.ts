import { describe, expect, it } from "vitest";
import { parseLiveFeed, type LiveFeed } from "../lib/live";
import { mergeLiveIntoClips, recentOrder } from "../lib/liveMerge";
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

describe("owner-reported 2026-12-16 clips (reused hook prefix, Short before Instagram)", () => {
  const NOW16 = new Date("2026-12-16T09:20:00Z");
  const savedDec14 = makeClip({
    id: "clip_2026-12-14_1022",
    posted_at: "2026-12-14T08:22:00.000Z",
    hook: "aternos: 4 hours queue / pilaris: you are in",
    tiktok: { views: 320 },
    instagram: { views: 371, likes: 5, comments: 0 },
  });
  const feed16 = feedOf({
    updated_at: "2026-12-16T09:20:00Z",
    tiktok: {
      updated_at: "2026-12-16T09:19:00Z",
      items: [
        { dur: "00:08", title: "aternos: 4 hours queue. pilaris: 0 seconds. free 4 GB, 24/7, no ads. pilaris.pro #minecraft #aternos #freehosting #fyp", date: "Dec 16, 10:59\u202fAM", views: 4, likes: 1, comments: 0 },
        { dur: "00:12", title: "aternos: 4 hours queue. pilaris: you are in. #minecraft #aternos #minecraftserver #fyp", date: "Dec 14, 10:22\u202fAM", views: 471, likes: 5, comments: 4 },
      ],
    },
    youtube: {
      updated_at: "2026-12-16T09:19:00Z",
      items: [
        { id: "IAV-HKpXOQs", views: 7, title: "aternos: 4 hours queue. pilaris: 0 seconds.", likes: 1 },
      ],
    },
  });

  it("lands the Short's views on today's TikTok card, not on the older saved clip with the same hook prefix", () => {
    const merged = mergeLiveIntoClips([savedDec14], feed16, NOW16);
    const today = merged.find((clip) => clip.id === "live-yt-IAV-HKpXOQs") as Clip;
    expect(today).toBeTruthy();
    expect(today.stats.tiktok.views).toBe(4);
    expect(today.stats.youtube.views).toBe(7);
    expect(today.stats.instagram.views).toBeNull();
    expect(bucharestDay(today.posted_at)).toBe("2026-12-16");
    expect(today.url).toBe("https://www.youtube.com/shorts/IAV-HKpXOQs");

    const dec14 = merged.find((clip) => clip.id === "clip_2026-12-14_1022") as Clip;
    expect(dec14.stats.youtube.views).toBeNull();
    expect(dec14.stats.tiktok.views).toBe(471);
    // No undated orphan card for the Short, and no views invented or lost.
    expect(merged).toHaveLength(2);
    expect(merged.filter((clip) => clip.stats.youtube.views === 7)).toHaveLength(1);
  });

  it("shows a TikTok+Shorts clip as one card while it is live, and no card once it leaves the feed (deleted)", () => {
    const withDeleted = feedOf({
      updated_at: "2026-12-16T09:20:00Z",
      tiktok: {
        items: [
          { dur: "00:08", title: "aternos slept at 12. pilaris does not sleep. free 4 GB -> pilaris.pro #minecraft", date: "Dec 16, 10:24\u202fAM", views: 3, likes: 0, comments: 0 },
        ],
      },
      youtube: {
        items: [
          { id: "ZZZZZZZZZZZ", views: 2, title: "aternos slept at 12. pilaris does not sleep.", likes: 0 },
        ],
      },
    });
    const live = mergeLiveIntoClips([], withDeleted, NOW16);
    const cards = live.filter((clip) => clip.hook.includes("slept at 12"));
    expect(cards).toHaveLength(1);
    expect(cards[0]?.stats.tiktok.views).toBe(3);
    expect(cards[0]?.stats.youtube.views).toBe(2);
    expect(bucharestDay(cards[0]?.posted_at as string)).toBe("2026-12-16");

    // Deleted from TikTok/YouTube: the feed no longer lists it, so the
    // dashboard must not keep showing it as an active clip.
    const afterDelete = mergeLiveIntoClips([], feedOf({ updated_at: "2026-12-16T09:20:00Z" }), NOW16);
    expect(afterDelete.some((clip) => clip.hook.includes("slept at 12"))).toBe(false);
  });
});

/**
 * The three clips the owner posted on 2026-12-15 (10:15, 13:05, 16:45
 * Bucharest) in their real feed shapes: TikTok title + display date only,
 * Instagram code + taken_at, and a YouTube Short whose sentence arrived in
 * the `id` field with no title at all.
 */
const TODAY_PAYLOAD = {
  updated_at: "2026-12-15T15:51:03Z",
  instagram: {
    updated_at: "2026-12-15T15:50:59Z",
    followers: 7,
    media_count: 3,
    total_views: 1592,
    total_likes: 17,
    items: [
      { code: "Dg-SPZHsnli", taken_at: "2026-12-15T14:51:52+00:00", local: "2026-12-15 16:51", views: 493, likes: 6, comments: 0, caption: "aternos slept at midnight. pilaris never sleeps. free 4 GB, no queue -> pilaris.pro #minecraft #minecraftserver #aternos" },
      { code: "Dg940n1MHeY", taken_at: "2026-12-15T11:09:46+00:00", local: "2026-12-15 13:09", views: 853, likes: 11, comments: 0, caption: "before school. server already on. no queue, no card. free minecraft hosting at pilaris.pro #minecraft #minecrafthosting" },
      { code: "Dg9lUs-MG5l", taken_at: "2026-12-15T08:19:23+00:00", local: "2026-12-15 10:19", views: 246, likes: 3, comments: 0, caption: "after school. you open your server. it got deleted. free minecraft server that keeps your world 24/7, 4 GB, no queue ->" },
    ],
  },
  youtube: {
    updated_at: "2026-12-15T15:51:03Z",
    items: [
      { id: "aternos slept at midnight. pilaris does not.", views: 321, likes: 4 },
      { id: "l8WTHR9jysM", views: 1083, title: "your free server got deleted after school. pilaris keeps your world.", likes: 1 },
    ],
  },
  tiktok: {
    updated_at: "2026-12-15T15:50:28Z",
    items: [
      { dur: "00:08", title: "aternos slept at midnight. pilaris never sleeps. free 4 GB -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 4:50\u202fPM", views: 56, likes: 1, comments: 0 },
      { dur: "00:08", title: "before school. server already on. free minecraft server, 4 GB, no queue, no card -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 1:11\u202fPM", views: 231, likes: 2, comments: 0 },
      { dur: "00:08", title: "after school. you open your server. it got deleted. free minecraft server that keeps your world 24/7, 4 GB, no queue -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp", date: "Dec 15, 10:20\u202fAM", views: 225, likes: 1, comments: 0 },
    ],
  },
};

describe("owner-reported 2026-12-15 clips (all three platforms)", () => {
  const feed = feedOf(TODAY_PAYLOAD);
  const merged = mergeLiveIntoClips([], feed, NOW);

  it("reads the sentence in the YouTube id field as the title, with no fake video id", () => {
    const [sleptShort] = feed.youtube?.items ?? [];
    expect(sleptShort?.id).toBeNull();
    expect(sleptShort?.title).toBe("aternos slept at midnight. pilaris does not.");
    const [afterSchoolShort] = (feed.youtube?.items ?? []).slice(1);
    expect(afterSchoolShort?.id).toBe("l8WTHR9jysM");
  });

  it("shows every one of today's clips, newest first, with all platform views", () => {
    const ordered = recentOrder(merged);
    expect(ordered.map((clip) => clip.id)).toEqual([
      "live-ig-Dg-SPZHsnli", // 16:45 clip
      "live-ig-Dg940n1MHeY", // 13:05 clip
      "live-ig-Dg9lUs-MG5l", // 10:15 clip
    ]);

    const newest = ordered[0] as Clip;
    expect(newest.stats.tiktok.views).toBe(56);
    expect(newest.stats.instagram.views).toBe(493);
    expect(newest.stats.youtube.views).toBe(321); // the sentence-id Short joined its dated twins
    expect(bucharestDay(newest.posted_at)).toBe("2026-12-15");
    expect(newest.hook).toContain("aternos slept at midnight");

    const at1015 = ordered[2] as Clip;
    expect(at1015.stats.youtube.views).toBe(1083);
    expect(at1015.stats.tiktok.views).toBe(225);
    expect(at1015.stats.instagram.views).toBe(246);
  });

  it("accounts for every feed item exactly once: card count and per-platform sums match the feed", () => {
    // 8 feed items (3 IG + 2 YT + 3 TT) grouped into their 3 creatives.
    expect(merged).toHaveLength(3);
    const sums = (platform: "tiktok" | "youtube" | "instagram") =>
      merged.reduce((total, clip) => total + (clip.stats[platform].views ?? 0), 0);
    expect(sums("instagram")).toBe(493 + 853 + 246);
    expect(sums("tiktok")).toBe(56 + 231 + 225);
    expect(sums("youtube")).toBe(321 + 1083);

    const today = aggregatePeriod(merged, "day", NOW).at(-1);
    expect(today?.key).toBe("2026-12-15");
    expect(today?.clipsPosted).toBe(3);
    expect(today?.totalViews).toBe(493 + 853 + 246 + 56 + 231 + 225 + 321 + 1083);
  });

  it("also merges the same Short when it arrives with a real id and paraphrased title", () => {
    const payload = structuredClone(TODAY_PAYLOAD) as typeof TODAY_PAYLOAD;
    payload.youtube.items = [
      { id: "AbC123xyz_-", views: 321, title: "aternos slept at midnight. pilaris does not." },
    ] as unknown as typeof payload.youtube.items;
    const merged2 = mergeLiveIntoClips([], feedOf(payload), NOW);
    const newest = recentOrder(merged2)[0] as Clip;
    expect(newest.id).toBe("live-ig-Dg-SPZHsnli");
    expect(newest.stats.youtube.views).toBe(321);
    expect(newest.url).toBe("https://www.youtube.com/shorts/AbC123xyz_-");
    expect(newest.stats.tiktok.views).toBe(56);
    expect(newest.stats.instagram.views).toBe(493);
  });

  it("keeps two unmatched sentence-id Shorts as two distinct visible cards", () => {
    const feed2 = feedOf({
      updated_at: "2026-12-15T15:51:03Z",
      youtube: {
        items: [
          { id: "completely different short about dragons", views: 10, likes: 1 },
          { id: "another short about spaceships and queues", views: 20, likes: 2 },
        ],
      },
    });
    const merged2 = mergeLiveIntoClips([], feed2, NOW);
    expect(merged2).toHaveLength(2);
    expect(new Set(merged2.map((clip) => clip.id)).size).toBe(2);
    expect(merged2.map((clip) => clip.hook).sort()).toEqual([
      "another short about spaceships and queues",
      "completely different short about dragons",
    ]);
    for (const clip of merged2) expect(clip.id.startsWith("live-yt-")).toBe(true);
  });

  it("does not let a saved Dec-14 clip swallow today's newest clip", () => {
    const saved = [
      makeClip({
        id: "clip_2026-12-14_1625",
        posted_at: "2026-12-14T14:25:00Z",
        hook: "9 pm the boys are on / aternos went to sleep",
        tiktok: { views: 581 },
        youtube: { views: 432 },
      }),
    ];
    const merged2 = mergeLiveIntoClips(saved, feed, NOW);
    const ordered = recentOrder(merged2);
    expect(ordered[0]?.id).toBe("live-ig-Dg-SPZHsnli");
    expect(ordered[0]?.stats.youtube.views).toBe(321);
    const dec14 = merged2.find((clip) => clip.id === "clip_2026-12-14_1625") as Clip;
    expect(dec14.stats.tiktok.views).toBe(581); // untouched: no feed item claimed it
    expect(dec14.stats.youtube.views).toBe(432);
  });
});
