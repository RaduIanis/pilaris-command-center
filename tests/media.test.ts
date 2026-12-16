import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER_THUMB_URL,
  buildMediaUrl,
  extractYouTubeId,
  fetchMediaManifest,
  findMediaForClip,
  hasPlayablePreview,
  parseMediaManifest,
  resolveMediaForClips,
  resolvePreview,
  resolveThumbSources,
  type MediaManifest,
} from "../lib/media";
import type { Clip } from "../lib/types";
import { makeClip } from "./helpers";

/**
 * Verbatim copy of the real https://stats.sneaky.cv/media.json fetched on
 * 2026-12-15, plus the real caption/title texts from
 * https://stats.sneaky.cv/live.json the same day. No invented media files:
 * every expected video/thumb below is a real hosted file.
 */
const REAL_MANIFEST_PAYLOAD = {
  base: "https://stats.sneaky.cv/media/",
  clips: [
    { keys: ["aternos slept at midnight"], video: "n17.mp4", thumb: "n17.jpg" },
    { keys: ["before school"], video: "n16.mp4", thumb: "n16.jpg" },
    { keys: ["after school"], video: "n15.mp4", thumb: "n15.jpg" },
    { keys: ["your free server got deleted after school"], video: "n15.mp4", thumb: "n15.jpg" },
    { keys: ["2 am. they built a base"], video: "n13.mp4", thumb: "n13.jpg" },
    { keys: ["your server died at 2 am"], video: "n13.mp4", thumb: "n13.jpg" },
    { keys: ["9 pm. the boys are on"], video: "n12.mp4", thumb: "n12.jpg" },
    { keys: ["aternos puts you behind 200 players"], video: "n11.mp4", thumb: "n11.jpg" },
    { keys: ["aternos puts you in a queue"], video: "n11.mp4", thumb: "n11.jpg" },
    { keys: ["aternos: 4 hours queue"], video: "n10.mp4", thumb: "n10.jpg" },
    { keys: ["no card, no queue"], video: "n10_ig.mp4", thumb: "n10_ig.jpg" },
    { keys: ["everything free"], video: "n4.mp4", thumb: "n4.jpg" },
    { keys: ["play before the bus comes"], video: "n8v.mp4", thumb: "n8v.jpg" },
    { keys: ["aternos vs pilaris"], video: "pilaris-q4.mp4", thumb: "pilaris-q4.jpg" },
  ],
};

const manifest = parseMediaManifest(REAL_MANIFEST_PAYLOAD) as MediaManifest;

function clipWith(patch: Partial<Clip>): Clip {
  return {
    ...makeClip({ id: "clip_x", posted_at: "2026-12-15T14:51:52Z", hook: "placeholder hook" }),
    ...patch,
  };
}

describe("parseMediaManifest", () => {
  it("parses the real manifest shape", () => {
    expect(manifest.base).toBe("https://stats.sneaky.cv/media/");
    expect(manifest.entries).toHaveLength(14);
    expect(manifest.entries[0]).toEqual({
      keys: ["aternos slept at midnight"],
      video: "n17.mp4",
      thumb: "n17.jpg",
    });
  });

  it("tolerates garbage without throwing", () => {
    expect(parseMediaManifest(null)).toBeNull();
    expect(parseMediaManifest("nope")).toBeNull();
    expect(parseMediaManifest([1, 2])).toBeNull();
    expect(parseMediaManifest({})).toBeNull();
    expect(parseMediaManifest({ base: 42, clips: "x" })).toBeNull();
    // Relative files with no base cannot be resolved: dropped, then null.
    expect(
      parseMediaManifest({ clips: [{ keys: ["a"], video: "n17.mp4", thumb: "n17.jpg" }] }),
    ).toBeNull();
  });

  it("drops malformed entries but keeps the usable ones", () => {
    const parsed = parseMediaManifest({
      base: "https://stats.sneaky.cv/media/",
      clips: [
        { keys: ["aternos slept at midnight"], video: "n17.mp4" },
        "junk",
        { keys: "not-an-array", video: "n16.mp4", thumb: "n16.jpg" },
        { keys: ["  before school  ", "", 7], video: " n16.mp4 ", thumb: "n16.jpg" },
      ],
    });
    expect(parsed?.entries).toEqual([
      { keys: [], video: "n16.mp4", thumb: "n16.jpg" },
      { keys: ["before school"], video: "n16.mp4", thumb: "n16.jpg" },
    ]);
  });

  it("keeps absolute file URLs even without a base", () => {
    const parsed = parseMediaManifest({
      clips: [
        {
          keys: ["aternos slept at midnight"],
          video: "https://stats.sneaky.cv/media/n17.mp4",
          thumb: "https://stats.sneaky.cv/media/n17.jpg",
        },
      ],
    });
    expect(parsed?.entries).toHaveLength(1);
    const media = findMediaForClip({ hook: "Aternos Slept At Midnight" }, parsed);
    expect(media?.videoUrl).toBe("https://stats.sneaky.cv/media/n17.mp4");
  });
});

describe("buildMediaUrl", () => {
  it("joins base and file with exactly one slash", () => {
    expect(buildMediaUrl("https://stats.sneaky.cv/media/", "n17.mp4")).toBe(
      "https://stats.sneaky.cv/media/n17.mp4",
    );
    expect(buildMediaUrl("https://stats.sneaky.cv/media", "n17.mp4")).toBe(
      "https://stats.sneaky.cv/media/n17.mp4",
    );
    expect(buildMediaUrl("https://stats.sneaky.cv/media/", "/n17.jpg")).toBe(
      "https://stats.sneaky.cv/media/n17.jpg",
    );
    expect(buildMediaUrl("https://stats.sneaky.cv/media//", "//n17.jpg")).toBe(
      "https://stats.sneaky.cv/media/n17.jpg",
    );
  });

  it("passes absolute URLs through untouched", () => {
    expect(buildMediaUrl("https://stats.sneaky.cv/media/", "https://cdn.example/x.mp4")).toBe(
      "https://cdn.example/x.mp4",
    );
  });
});

describe("findMediaForClip with the real manifest and real feed texts", () => {
  const cases: Array<{ text: string; video: string; thumb: string }> = [
    {
      text: "aternos slept at midnight. pilaris never sleeps. free 4 GB -> pilaris.pro #minecraft #minecraftserver #aternos #freehosting #fyp",
      video: "n17.mp4",
      thumb: "n17.jpg",
    },
    {
      text: "before school. server already on. free minecraft server, 4 GB, no queue, no card -> pilaris.pro #minecraft",
      video: "n16.mp4",
      thumb: "n16.jpg",
    },
    {
      text: "after school. you open your server. it got deleted. free minecraft server that keeps your world 24/7, 4 GB, no queue ->",
      video: "n15.mp4",
      thumb: "n15.jpg",
    },
    {
      text: "your free server got deleted after school. pilaris keeps your world.",
      video: "n15.mp4",
      thumb: "n15.jpg",
    },
    {
      text: "2 am. they built a base without you. pilaris is up 24/7 - 4 GB free -> pilaris.pro",
      video: "n13.mp4",
      thumb: "n13.jpg",
    },
    {
      text: "your server died at 2 am? ours didn't",
      video: "n13.mp4",
      thumb: "n13.jpg",
    },
    {
      text: "9 pm. the boys are on. aternos went to sleep. so they left. pilaris: awake 24/7, 4 gb, free -> pilaris.pro",
      video: "n12.mp4",
      thumb: "n12.jpg",
    },
    {
      text: "aternos puts you behind 200 players. pilaris has zero queue. 4 GB RAM, no ads, no card.",
      video: "n11.mp4",
      thumb: "n11.jpg",
    },
    {
      text: "aternos puts you in a queue. pilaris doesn't.",
      video: "n11.mp4",
      thumb: "n11.jpg",
    },
    {
      text: "aternos: 4 hours queue. pilaris: you are in. free minecraft server, 4 GB RAM, no ads, no card, 24/7. pilaris.pro",
      video: "n10.mp4",
      thumb: "n10.jpg",
    },
    {
      text: "free minecraft server, no card, no queue -> pilaris.pro",
      video: "n10_ig.mp4",
      thumb: "n10_ig.jpg",
    },
    {
      text: "everything free. no card, no ads, no queue. free minecraft hosting at pilaris.pro",
      video: "n4.mp4",
      thumb: "n4.jpg",
    },
    {
      text: "play before the bus comes. free minecraft server in 2 clicks. pilaris.pro",
      video: "n8v.mp4",
      thumb: "n8v.jpg",
    },
    {
      text: "aternos vs pilaris: 4h queue or instant start? pilaris.pro",
      video: "pilaris-q4.mp4",
      thumb: "pilaris-q4.jpg",
    },
  ];

  it("matches every real creative to its hosted file (same media on every platform)", () => {
    for (const { text, video, thumb } of cases) {
      const media = findMediaForClip({ hook: text }, manifest);
      expect(media?.videoUrl, text).toBe(`https://stats.sneaky.cv/media/${video}`);
      expect(media?.thumbUrl, text).toBe(`https://stats.sneaky.cv/media/${thumb}`);
    }
  });

  it("matches case-insensitively when the text is upper-case", () => {
    const media = findMediaForClip(
      { hook: "ATERNOS SLEPT AT MIDNIGHT. PILARIS NEVER SLEEPS." },
      manifest,
    );
    expect(media?.videoUrl).toBe("https://stats.sneaky.cv/media/n17.mp4");
  });

  it("matches on the caption when the hook does not contain the key", () => {
    // A merged clip whose short YouTube hook is a paraphrase, but whose
    // Instagram caption carries the manifest key verbatim.
    const media = findMediaForClip(
      {
        hook: "your server died at 2 am? ours didn't",
        caption:
          "2 am. they built a base without you. pilaris is up 24/7 - 4 GB free -> pilaris.pro #minecraft",
      },
      manifest,
    );
    expect(media?.thumbUrl).toBe("https://stats.sneaky.cv/media/n13.jpg");
  });

  it("any one of several keys matches, and the longest key wins", () => {
    const multi = parseMediaManifest({
      base: "https://stats.sneaky.cv/media/",
      clips: [
        { keys: ["nothing here", "Aternos Slept At Midnight"], video: "n17.mp4", thumb: "n17.jpg" },
        { keys: ["aternos slept"], video: "n16.mp4", thumb: "n16.jpg" },
      ],
    });
    const media = findMediaForClip({ caption: "well aternos slept at midnight ok" }, multi);
    expect(media?.videoUrl).toBe("https://stats.sneaky.cv/media/n17.mp4");
  });

  it("a later clip's specific key beats an older clip's generic prefix entry, in either manifest order", () => {
    // The 2026-12-16 bug: the new "0 seconds" creative reuses the Dec-14
    // clip's hook prefix. Its own longer key must win over the generic
    // "aternos: 4 hours queue" -> n10 entry wherever that entry sits.
    const specific = { keys: ["aternos: 4 hours queue. pilaris: 0 seconds"], video: "n19.mp4", thumb: "n19.jpg" };
    const generic = { keys: ["aternos: 4 hours queue"], video: "n10.mp4", thumb: "n10.jpg" };
    const hook = "aternos: 4 hours queue. pilaris: 0 seconds. free 4 GB, 24/7, no ads. pilaris.pro #minecraft";
    for (const clips of [[generic, specific], [specific, generic]]) {
      const m = parseMediaManifest({ base: "https://stats.sneaky.cv/media/", clips });
      expect(findMediaForClip({ hook }, m)?.videoUrl).toBe("https://stats.sneaky.cv/media/n19.mp4");
      expect(findMediaForClip({ hook }, m)?.thumbUrl).toBe("https://stats.sneaky.cv/media/n19.jpg");
      // The older creative still resolves to its own file through the generic key.
      const old = findMediaForClip({ hook: "aternos: 4 hours queue. pilaris: you are in. free minecraft server" }, m);
      expect(old?.videoUrl).toBe("https://stats.sneaky.cv/media/n10.mp4");
    }
  });

  it("returns null for unmatched clips and for a missing manifest", () => {
    expect(findMediaForClip({ hook: "brand new clip about dragons and queues" }, manifest)).toBeNull();
    expect(findMediaForClip({ hook: "aternos slept at midnight" }, null)).toBeNull();
    expect(findMediaForClip({ hook: "", caption: null }, manifest)).toBeNull();
    expect(findMediaForClip({}, manifest)).toBeNull();
  });
});

describe("resolveMediaForClips (a file stays with its own creative)", () => {
  const oldSaved = clipWith({
    id: "clip_2026-12-14_1022",
    posted_at: "2026-12-14T08:22:00.000Z",
    hook: "aternos: 4 hours queue / pilaris: you are in",
  });
  const oldRepost = clipWith({
    id: "live-ig-Dg7HD6nyU3V",
    posted_at: "2026-12-14T09:16:29.000Z",
    hook: "aternos: 4 hours queue. pilaris: you are in. free minecraft server, 4 GB RAM, no ads, no card, 24/7. pilaris.pro",
  });
  const newClip = clipWith({
    id: "live-tt-new",
    posted_at: "2026-12-16T08:59:00.000Z",
    hook: "aternos: 4 hours queue. pilaris: 0 seconds. free 4 GB, 24/7, no ads. pilaris.pro #minecraft #aternos #freehosting #fyp",
  });

  it("keeps the file for the older creative and its reposts, and demotes the divergent newer clip", () => {
    // Per-clip matching alone claims n10 for the new clip too (shared hook
    // prefix) — that was the wrong-preview bug. Across the gallery, the
    // Dec-14 creative owns n10; the Dec-16 "0 seconds" clip has different
    // identifying text, so it must not inherit another clip's footage.
    expect(findMediaForClip(newClip, manifest)?.videoUrl).toBe("https://stats.sneaky.cv/media/n10.mp4");
    const resolved = resolveMediaForClips([newClip, oldRepost, oldSaved], manifest);
    expect(resolved.get(oldSaved.id)?.videoUrl).toBe("https://stats.sneaky.cv/media/n10.mp4");
    expect(resolved.get(oldRepost.id)?.videoUrl).toBe("https://stats.sneaky.cv/media/n10.mp4");
    expect(resolved.has(newClip.id)).toBe(false);
  });

  it("gives the newer clip its own file once the manifest carries its specific entry", () => {
    const withSpecific = parseMediaManifest({
      base: "https://stats.sneaky.cv/media/",
      clips: [
        ...REAL_MANIFEST_PAYLOAD.clips,
        { keys: ["aternos: 4 hours queue. pilaris: 0 seconds"], video: "n19.mp4", thumb: "n19.jpg" },
      ],
    });
    const resolved = resolveMediaForClips([oldSaved, oldRepost, newClip], withSpecific);
    expect(resolved.get(newClip.id)?.videoUrl).toBe("https://stats.sneaky.cv/media/n19.mp4");
    expect(resolved.get(newClip.id)?.thumbUrl).toBe("https://stats.sneaky.cv/media/n19.jpg");
    expect(resolved.get(oldSaved.id)?.videoUrl).toBe("https://stats.sneaky.cv/media/n10.mp4");
  });

  it("leaves single-match and unmatched clips untouched, and null for a missing manifest", () => {
    const resolved = resolveMediaForClips([oldSaved, clipWith({ id: "x", hook: "dragons" })], manifest);
    expect(resolved.get(oldSaved.id)?.thumbUrl).toBe("https://stats.sneaky.cv/media/n10.jpg");
    expect(resolved.has("x")).toBe(false);
    expect(resolveMediaForClips([oldSaved], null).size).toBe(0);
  });
});

describe("extractYouTubeId", () => {
  const clip = (patch: Partial<Clip>) => clipWith(patch);

  it("reads ids from Shorts, watch, embed and youtu.be URLs", () => {
    expect(
      extractYouTubeId(clip({ url: "https://www.youtube.com/shorts/F7JQUyAXVxQ" })),
    ).toBe("F7JQUyAXVxQ");
    expect(
      extractYouTubeId(clip({ url: "https://www.youtube.com/watch?v=l8WTHR9jysM&t=3s" })),
    ).toBe("l8WTHR9jysM");
    expect(
      extractYouTubeId(clip({ video_embed_url: "https://www.youtube.com/embed/Xd1X0kSC7-k" })),
    ).toBe("Xd1X0kSC7-k");
    expect(extractYouTubeId(clip({ url: "https://youtu.be/fcM80sQNApk?si=abc" }))).toBe(
      "fcM80sQNApk",
    );
  });

  it("reads live-yt-<id> synthetic ids and bare 11-char ids", () => {
    expect(extractYouTubeId(clip({ id: "live-yt-I6t45JsM7k0" }))).toBe("I6t45JsM7k0");
    expect(extractYouTubeId(clip({ id: "F7JQUyAXVxQ" }))).toBe("F7JQUyAXVxQ");
  });

  it("never mistakes a sentence or a synthetic hash for a video id", () => {
    expect(
      extractYouTubeId(clip({ id: "live-yt-aternos slept at midnight. pilaris does not." })),
    ).toBeNull();
    // 8-hex-char hash suffix used for title-in-id Shorts.
    expect(extractYouTubeId(clip({ id: "live-yt-1a2b3c4d" }))).toBeNull();
    expect(extractYouTubeId(clip({ id: "live-ig-Dg-SPZHsnli" }))).toBeNull();
    expect(
      extractYouTubeId(clip({ url: "https://www.instagram.com/reel/Dg-SPZHsnli/" })),
    ).toBeNull();
  });
});

describe("thumbnail fallback order", () => {
  it("manifest thumb first, ahead of stored thumbnail and YouTube thumb", () => {
    const clip = clipWith({
      hook: "aternos slept at midnight. pilaris never sleeps.",
      thumbnail_url: "https://i.ytimg.com/vi/zzzzzzzzzzz/hqdefault.jpg",
      url: "https://www.youtube.com/shorts/F7JQUyAXVxQ",
    });
    const media = findMediaForClip(clip, manifest);
    const sources = resolveThumbSources(clip, media);
    expect(sources[0]).toBe("https://stats.sneaky.cv/media/n17.jpg");
    expect(sources).toContain("https://i.ytimg.com/vi/F7JQUyAXVxQ/hqdefault.jpg");
    expect(sources[sources.length - 1]).toBe(PLACEHOLDER_THUMB_URL);
  });

  it("without a manifest match, the stored thumbnail wins over YouTube", () => {
    const clip = clipWith({
      hook: "brand new clip about dragons",
      thumbnail_url: "https://example.com/saved-thumb.jpg",
      url: "https://www.youtube.com/shorts/F7JQUyAXVxQ",
    });
    expect(resolveThumbSources(clip, null)).toEqual([
      "https://example.com/saved-thumb.jpg",
      "https://i.ytimg.com/vi/F7JQUyAXVxQ/hqdefault.jpg",
      PLACEHOLDER_THUMB_URL,
    ]);
  });

  it("without manifest or stored thumb, YouTube hqdefault is used", () => {
    const clip = clipWith({ hook: "dragons", url: "https://www.youtube.com/shorts/F7JQUyAXVxQ" });
    expect(resolveThumbSources(clip, null)).toEqual([
      "https://i.ytimg.com/vi/F7JQUyAXVxQ/hqdefault.jpg",
      PLACEHOLDER_THUMB_URL,
    ]);
  });

  it("with nothing at all, only the branded placeholder remains", () => {
    const clip = clipWith({ hook: "dragons" });
    expect(resolveThumbSources(clip, null)).toEqual([PLACEHOLDER_THUMB_URL]);
  });

  it("the placeholder is a branded PILARIS image, not raw placeholder text", () => {
    expect(PLACEHOLDER_THUMB_URL.startsWith("data:image/svg+xml")).toBe(true);
    const svg = decodeURIComponent(PLACEHOLDER_THUMB_URL.split(",").slice(1).join(","));
    expect(svg).toContain("PILARIS");
    expect(svg.toLowerCase()).not.toContain("no thumbnail");
  });

  it("dedupes a stored thumbnail that equals the YouTube thumb", () => {
    const clip = clipWith({
      thumbnail_url: "https://i.ytimg.com/vi/F7JQUyAXVxQ/hqdefault.jpg",
      url: "https://www.youtube.com/shorts/F7JQUyAXVxQ",
    });
    expect(resolveThumbSources(clip, null)).toEqual([
      "https://i.ytimg.com/vi/F7JQUyAXVxQ/hqdefault.jpg",
      PLACEHOLDER_THUMB_URL,
    ]);
  });
});

describe("resolvePreview", () => {
  it("uses the manifest MP4 ahead of a stored video_url", () => {
    const clip = clipWith({
      hook: "aternos slept at midnight. pilaris never sleeps.",
      video_url: "https://example.com/old.mp4",
    });
    const media = findMediaForClip(clip, manifest);
    expect(resolvePreview(clip, media)).toEqual({
      kind: "video",
      url: "https://stats.sneaky.cv/media/n17.mp4",
    });
    expect(hasPlayablePreview(clip, media)).toBe(true);
  });

  it("falls back to the stored video_url when unmatched", () => {
    const clip = clipWith({ hook: "dragons", video_url: "https://example.com/clip.mp4" });
    expect(resolvePreview(clip, null)).toEqual({
      kind: "video",
      url: "https://example.com/clip.mp4",
    });
  });

  it("embeds YouTube when there is no MP4", () => {
    const clip = clipWith({
      hook: "dragons",
      url: "https://www.youtube.com/shorts/F7JQUyAXVxQ",
    });
    expect(resolvePreview(clip, null)).toEqual({
      kind: "youtube",
      url: "https://www.youtube.com/embed/F7JQUyAXVxQ",
      id: "F7JQUyAXVxQ",
    });
    expect(hasPlayablePreview(clip, null)).toBe(true);
  });

  it("has no preview for an unmatched clip with no video and no YouTube id", () => {
    const clip = clipWith({ hook: "dragons" });
    expect(resolvePreview(clip, null)).toBeNull();
    expect(hasPlayablePreview(clip, null)).toBe(false);
  });
});

describe("fetchMediaManifest", () => {
  const okFetch = (payload: unknown) =>
    (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => payload,
      }) as Response) as unknown as typeof fetch;

  it("fetches and parses the real manifest payload", async () => {
    const parsed = await fetchMediaManifest(
      "https://stats.sneaky.cv/media.json",
      okFetch(REAL_MANIFEST_PAYLOAD),
    );
    expect(parsed?.entries).toHaveLength(14);
    expect(findMediaForClip({ hook: "before school. server already on." }, parsed)?.videoUrl).toBe(
      "https://stats.sneaky.cv/media/n16.mp4",
    );
  });

  it("resolves null (never throws) on HTTP failure, network failure, and bad JSON", async () => {
    const httpFail = (async () =>
      ({ ok: false, status: 503, json: async () => ({}) }) as Response) as unknown as typeof fetch;
    expect(await fetchMediaManifest("https://x/media.json", httpFail)).toBeNull();

    const netFail = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchMediaManifest("https://x/media.json", netFail)).toBeNull();

    const badJson = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error("not json");
        },
      }) as unknown as Response) as unknown as typeof fetch;
    expect(await fetchMediaManifest("https://x/media.json", badJson)).toBeNull();

    const garbage = okFetch({ hello: "world" });
    expect(await fetchMediaManifest("https://x/media.json", garbage)).toBeNull();
  });
});
