import {
  REVIEW_CATEGORIES,
  normalizePlatform,
  type ClipReview,
  type ClipReviewInput,
  type Platform,
  type ReviewCategory,
} from "./types";

/**
 * Validation and merge logic for per-clip star reviews (see `clip_reviews`
 * in lib/schema.ts). Payloads arrive from the dashboard review form and the
 * quick overall star on each clip card:
 *
 *   { "hook": 5, "sound": 4, "visuals": 3, "text": 4, "pacing": 5,
 *     "overall": 4, "note": "ce mi-a plăcut..." }
 *
 * `*_score` spellings are accepted too. A score is 1..5, or null/0 to clear
 * it; an absent key leaves the stored value untouched, so a quick overall
 * star never wipes category scores or the note. When no overall is sent,
 * the overall becomes the rounded average of the category scores that are
 * set after this write (computed by mergeReview for a fresh review; for an
 * edit the stored overall is kept unless categories are sent without one).
 */

export const MAX_REVIEW_NOTE_LENGTH = 2000;
export const MAX_REVIEW_TITLE_LENGTH = 500;

const SCORE_KEY: Record<
  ReviewCategory,
  "hook_score" | "sound_score" | "visuals_score" | "text_score" | "pacing_score"
> = {
  hook: "hook_score",
  sound: "sound_score",
  visuals: "visuals_score",
  text: "text_score",
  pacing: "pacing_score",
};

export type ReviewValidation =
  | { ok: true; input: ClipReviewInput }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type ScoreRead = { present: boolean; value: number | null; error?: string };

/** Reads one 1..5 score field. Absent = not present; null/0 = clear to null. */
function readScore(record: Record<string, unknown>, names: string[], label: string): ScoreRead {
  for (const name of names) {
    if (!(name in record)) continue;
    const raw = record[name];
    if (raw === null || raw === undefined) return { present: true, value: null };
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 5) {
      return { present: true, value: null, error: `${label} must be an integer from 1 to 5` };
    }
    return { present: true, value: raw === 0 ? null : raw };
  }
  return { present: false, value: null };
}

/** Rounded average of the set category scores, or null when none are set. */
export function averageCategoryScore(
  scores: Partial<Record<ReviewCategory, number | null>>,
): number | null {
  const present = REVIEW_CATEGORIES.flatMap((category) => {
    const value = scores[category];
    return value === null || value === undefined ? [] : [value];
  });
  if (present.length === 0) return null;
  return Math.round(present.reduce((sum, value) => sum + value, 0) / present.length);
}

function readPlatforms(record: Record<string, unknown>): Platform[] | undefined {
  const raw = record.platforms;
  if (!Array.isArray(raw)) return undefined;
  const out: Platform[] = [];
  for (const value of raw) {
    const platform = normalizePlatform(value);
    if (platform && !out.includes(platform)) out.push(platform);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Validates a review payload for `clipKey` (the saved clip id, or the stable
 * live id of a feed-only clip). At least one score or a non-empty note is
 * required. Snapshot fields (title/platform/posted_at) are optional and are
 * stored so the pipeline endpoint can describe the clip without a join.
 */
export function validateReviewPayload(payload: unknown, clipKey: string): ReviewValidation {
  if (!isRecord(payload)) return { ok: false, error: "review body must be a JSON object" };
  const key = clipKey.trim();
  if (!key) return { ok: false, error: "a clip id is required" };

  const input: ClipReviewInput = { clip_key: key };
  let hasContent = false;

  for (const category of REVIEW_CATEGORIES) {
    const short = category;
    const read = readScore(payload, [short, SCORE_KEY[category]], category);
    if (read.error) return { ok: false, error: read.error };
    if (read.present) {
      input[SCORE_KEY[category]] = read.value;
      if (read.value !== null) hasContent = true;
    }
  }

  const overall = readScore(payload, ["overall", "overall_score", "rating"], "overall");
  if (overall.error) return { ok: false, error: overall.error };
  if (overall.present) {
    input.overall_score = overall.value;
    if (overall.value !== null) hasContent = true;
  } else {
    // No overall sent: on a fresh/category write the overall follows the
    // average of the categories sent here (mergeReview reconciles edits).
    const average = averageCategoryScore({
      hook: input.hook_score ?? null,
      sound: input.sound_score ?? null,
      visuals: input.visuals_score ?? null,
      text: input.text_score ?? null,
      pacing: input.pacing_score ?? null,
    });
    if (average !== null) {
      input.overall_score = average;
      hasContent = true;
    }
  }

  if ("note" in payload && payload.note !== undefined) {
    if (typeof payload.note !== "string") return { ok: false, error: "note must be text" };
    const note = payload.note.trim();
    if (note.length > MAX_REVIEW_NOTE_LENGTH) {
      return { ok: false, error: `note must be at most ${MAX_REVIEW_NOTE_LENGTH} characters` };
    }
    input.note = note;
    if (note.length > 0) hasContent = true;
  }

  if ("title" in payload && payload.title !== undefined) {
    if (typeof payload.title !== "string") return { ok: false, error: "title must be text" };
    const title = payload.title.trim();
    if (title.length > MAX_REVIEW_TITLE_LENGTH) {
      return { ok: false, error: `title must be at most ${MAX_REVIEW_TITLE_LENGTH} characters` };
    }
    if (title) input.title = title;
  }

  if ("platform" in payload && payload.platform !== undefined) {
    input.platform = payload.platform === null ? null : normalizePlatform(payload.platform);
    if (payload.platform !== null && input.platform === null) {
      return { ok: false, error: "platform must be tiktok, youtube or instagram" };
    }
  }

  const platforms = readPlatforms(payload);
  if (platforms) input.platforms = platforms;

  if ("posted_at" in payload && payload.posted_at !== undefined) {
    if (payload.posted_at === null) {
      input.posted_at = null;
    } else if (typeof payload.posted_at === "string" && payload.posted_at.trim()) {
      const parsed = new Date(payload.posted_at);
      if (Number.isNaN(parsed.getTime())) return { ok: false, error: "posted_at must be a valid date" };
      input.posted_at = parsed.toISOString();
    }
  }

  if (!hasContent) {
    return { ok: false, error: "rate at least one category or the overall score, or add a note" };
  }

  return { ok: true, input };
}

/**
 * Applies a validated write to the stored review (or starts a fresh one).
 * Absent fields keep their stored values; `created_at` never moves;
 * `updated_at` becomes `nowIso`. Category scores sent without an explicit
 * overall recompute the overall from the merged category scores, unless the
 * write only touched the note/snapshot fields.
 */
export function mergeReview(
  existing: ClipReview | null,
  input: ClipReviewInput,
  nowIso: string,
): ClipReview {
  const base: ClipReview = existing ?? {
    clip_key: input.clip_key,
    clip_id: input.clip_id ?? input.clip_key,
    title: input.title ?? "",
    platform: input.platform ?? null,
    platforms: input.platforms ?? [],
    posted_at: input.posted_at ?? null,
    hook_score: null,
    sound_score: null,
    visuals_score: null,
    text_score: null,
    pacing_score: null,
    overall_score: null,
    note: "",
    created_at: nowIso,
    updated_at: nowIso,
  };

  const merged: ClipReview = { ...base };
  if (input.clip_id !== undefined) merged.clip_id = input.clip_id;
  if (input.title !== undefined && input.title !== "") merged.title = input.title;
  if (input.platform !== undefined) merged.platform = input.platform;
  if (input.platforms !== undefined) merged.platforms = input.platforms;
  if (input.posted_at !== undefined) merged.posted_at = input.posted_at;
  for (const category of REVIEW_CATEGORIES) {
    const field = SCORE_KEY[category];
    const value = input[field];
    if (value !== undefined) merged[field] = value;
  }
  if (input.note !== undefined) merged.note = input.note;

  const categoriesSent = REVIEW_CATEGORIES.some((category) => input[SCORE_KEY[category]] !== undefined);
  if (input.overall_score !== undefined) {
    merged.overall_score = input.overall_score;
  } else if (categoriesSent) {
    merged.overall_score = averageCategoryScore({
      hook: merged.hook_score,
      sound: merged.sound_score,
      visuals: merged.visuals_score,
      text: merged.text_score,
      pacing: merged.pacing_score,
    });
  }

  merged.updated_at = nowIso;
  return merged;
}
