import { describe, expect, it } from "vitest";
import { mergeReview, validateReviewPayload } from "../lib/reviews";
import { createMemoryStore } from "../lib/store-memory";

const KEY = "live-ig-Dg-SPZHsnli";
const T1 = "2026-12-15T15:00:00.000Z";
const T2 = "2026-12-15T16:00:00.000Z";

describe("validateReviewPayload", () => {
  it("accepts a full category review and derives the overall as the rounded average", () => {
    const result = validateReviewPayload(
      {
        hook: 5,
        sound: 4,
        visuals: 3,
        text: 4,
        pacing: 5,
        note: "  hook lovește din prima secundă; muzica e prea tare la final  ",
        title: "aternos slept at midnight. pilaris never sleeps.",
        platform: "tt",
        platforms: ["tiktok", "shorts", "instagram", "tiktok"],
        posted_at: "2026-12-15T14:50:00Z",
      },
      KEY,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.clip_key).toBe(KEY);
    expect(result.input.hook_score).toBe(5);
    expect(result.input.sound_score).toBe(4);
    expect(result.input.overall_score).toBe(4); // (5+4+3+4+5)/5 = 4.2 -> 4
    expect(result.input.note).toBe("hook lovește din prima secundă; muzica e prea tare la final");
    expect(result.input.platform).toBe("tiktok");
    expect(result.input.platforms).toEqual(["tiktok", "youtube", "instagram"]);
    expect(result.input.posted_at).toBe("2026-12-15T14:50:00.000Z");
  });

  it("keeps an explicit overall separate from the category average", () => {
    const result = validateReviewPayload({ hook: 5, pacing: 5, overall: 3 }, KEY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.overall_score).toBe(3);
  });

  it("accepts the *_score spellings and a quick overall-only write", () => {
    const result = validateReviewPayload({ overall_score: 4 }, KEY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input.overall_score).toBe(4);
    expect(result.input.hook_score).toBeUndefined(); // absent = leave stored value alone

    const byScore = validateReviewPayload({ hook_score: 2 }, KEY);
    expect(byScore.ok).toBe(true);
    if (!byScore.ok) return;
    expect(byScore.input.hook_score).toBe(2);
    expect(byScore.input.overall_score).toBe(2);
  });

  it("accepts note-only and clears scores sent as null or 0", () => {
    const noteOnly = validateReviewPayload({ note: "totul ok" }, KEY);
    expect(noteOnly.ok).toBe(true);

    const cleared = validateReviewPayload({ hook: 0, sound: null, overall: 4 }, KEY);
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.input.hook_score).toBeNull();
    expect(cleared.input.sound_score).toBeNull();
  });

  it.each([
    ["score above 5", { hook: 6 }],
    ["score below 1 (negative)", { hook: -1 }],
    ["fractional score", { visuals: 2.5 }],
    ["text score", { pacing: "5" }],
    ["empty review", {}],
    ["only clearings", { hook: null }],
    ["whitespace-only note", { note: "   " }],
    ["overlong note", { overall: 3, note: "x".repeat(2001) }],
    ["unknown platform", { overall: 3, platform: "facebook" }],
    ["bad posted_at", { overall: 3, posted_at: "yesterday-ish" }],
    ["non-object body", "review"],
    ["array body", [1, 2, 3]],
  ])("rejects %s", (_label, payload) => {
    const result = validateReviewPayload(payload, KEY);
    expect(result.ok).toBe(false);
  });

  it("rejects an empty clip key", () => {
    expect(validateReviewPayload({ overall: 3 }, "  ").ok).toBe(false);
  });
});

describe("mergeReview (one editable review per clip)", () => {
  it("starts a fresh review from a validated write", () => {
    const validated = validateReviewPayload({ hook: 5, sound: 4, note: "bun" }, KEY);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    const created = mergeReview(null, { ...validated.input, clip_id: KEY }, T1);
    expect(created.created_at).toBe(T1);
    expect(created.updated_at).toBe(T1);
    expect(created.hook_score).toBe(5);
    expect(created.overall_score).toBe(5); // rounded average of 5 and 4
    expect(created.note).toBe("bun");
  });

  it("a quick overall star does not wipe categories or the note, and keeps created_at", () => {
    const first = validateReviewPayload(
      { hook: 5, sound: 4, visuals: 3, text: 4, pacing: 5, overall: 4, note: "păstrez asta" },
      KEY,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const created = mergeReview(null, first.input, T1);

    const quick = validateReviewPayload({ overall: 2 }, KEY);
    expect(quick.ok).toBe(true);
    if (!quick.ok) return;
    const edited = mergeReview(created, quick.input, T2);

    expect(edited.overall_score).toBe(2);
    expect(edited.hook_score).toBe(5);
    expect(edited.pacing_score).toBe(5);
    expect(edited.note).toBe("păstrez asta");
    expect(edited.created_at).toBe(T1);
    expect(edited.updated_at).toBe(T2);
  });

  it("recomputes the overall from merged categories when only categories are sent", () => {
    const first = validateReviewPayload({ hook: 5, overall: 1 }, KEY);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const created = mergeReview(null, first.input, T1);

    const edit = mergeReview(created, { clip_key: KEY, sound_score: 3 }, T2);
    expect(edit.hook_score).toBe(5); // kept
    expect(edit.overall_score).toBe(4); // (5+3)/2, explicit overall no longer pinned
  });

  it("clears a category sent as null without touching the rest", () => {
    const created = mergeReview(null, { clip_key: KEY, hook_score: 5, sound_score: 4 }, T1);
    const edited = mergeReview(created, { clip_key: KEY, hook_score: null }, T2);
    expect(edited.hook_score).toBeNull();
    expect(edited.sound_score).toBe(4);
    expect(edited.overall_score).toBe(4);
  });
});

describe("memory store review persistence", () => {
  it("saves, edits in place (one row per clip), lists newest first and reloads by key", async () => {
    const store = createMemoryStore();
    await store.init();

    const first = await store.upsertReview({
      clip_key: KEY,
      clip_id: KEY,
      title: "aternos slept at midnight. pilaris never sleeps.",
      platform: "instagram",
      platforms: ["tiktok", "instagram"],
      posted_at: "2026-12-15T14:50:00.000Z",
      hook_score: 5,
      overall_score: 5,
      note: "prima variantă",
    });
    expect(first.created_at).toBe(first.updated_at);

    await store.upsertReview({
      clip_key: "clip_2026-12-14_1950",
      clip_id: "clip_2026-12-14_1950",
      title: "2 am they built a base without you",
      overall_score: 3,
    });

    // Edit the first clip: same key, so still one review for it.
    const edited = await store.upsertReview({ clip_key: KEY, overall_score: 4, note: "revizuit" });
    expect(edited.created_at).toBe(first.created_at);
    expect(edited.hook_score).toBe(5); // quick overall kept the category
    expect(edited.title).toBe(first.title);

    const all = await store.listReviews(200);
    expect(all).toHaveLength(2);
    expect(all[0]?.clip_key).toBe(KEY); // most recently updated first
    expect(all.map((review) => review.clip_key)).toContain("clip_2026-12-14_1950");

    const reloaded = await store.getReview(KEY);
    expect(reloaded?.note).toBe("revizuit");
    expect(reloaded?.overall_score).toBe(4);
    expect(await store.getReview("never-reviewed")).toBeNull();

    // The pipeline shape: key/title/platform/date + scores/overall/note/times.
    expect(reloaded).toMatchObject({
      clip_key: KEY,
      title: "aternos slept at midnight. pilaris never sleeps.",
      platform: "instagram",
      platforms: ["tiktok", "instagram"],
      posted_at: "2026-12-15T14:50:00.000Z",
    });
  });

  it("survives ingest of the same clip (reviews are never reset by ingest)", async () => {
    const store = createMemoryStore();
    await store.init();
    await store.upsertReview({ clip_key: "clip_new", clip_id: "clip_new", overall_score: 5, note: "bun" });
    await store.ingest({
      clips: [{ id: "clip_new", hook: "hook nou", stats: [{ platform: "tiktok", views: 10 }] }],
    });
    const review = await store.getReview("clip_new");
    expect(review?.overall_score).toBe(5);
    expect(review?.note).toBe("bun");
  });
});
