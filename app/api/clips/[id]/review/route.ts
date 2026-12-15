import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { validateReviewPayload } from "@/lib/reviews";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/clips/:id/review (session cookie) — saves the owner's detailed
 * star review for one clip: category scores (hook, sound, visuals, text,
 * pacing), an overall score and a free-text note. `:id` is the saved clip
 * id, or the stable live-feed id (`live-ig-…`, `live-yt-…`, `live-tt-…`) for
 * a clip that exists only in the live feed. One review per clip: sending
 * again edits it. Absent fields keep their stored values, so the quick
 * overall star on a clip card never wipes categories or the note. For a
 * saved clip the overall also syncs to the clip's existing `rating`.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const { id } = await context.params;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON" }, { status: 400 });
  }

  const validated = validateReviewPayload(payload, id);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
  }

  const store = await getStore();
  const savedClip = await store.getClip(id).catch(() => null);
  const input = { ...validated.input, clip_id: savedClip ? savedClip.id : id };
  if (!input.title && savedClip) input.title = savedClip.hook;
  if (input.platform === undefined && savedClip) input.platform = savedClip.platform;
  if (input.posted_at === undefined && savedClip) input.posted_at = savedClip.posted_at;

  const review = await store.upsertReview(input);
  if (savedClip && review.overall_score !== null) {
    await store.rateClip(savedClip.id, review.overall_score).catch(() => null);
  }

  return NextResponse.json({ ok: true, review });
}
