import { NextResponse } from "next/server";
import { isAuthed, isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/clips/reviews — the owner's latest per-clip reviews, newest
 * update first, for Buffy's clip pipeline. Auth: the owner session cookie
 * or `Authorization: Bearer $INGEST_TOKEN` (the same token as /api/ingest).
 *
 * Query: `?limit=200` (default 200, max 500), `?clip_key=<key>` for one
 * clip's review. Each entry carries the clip key/title/platform(s)/date,
 * the five category scores, the overall score, the note and the
 * created/updated times. Rows live in the `clip_reviews` Postgres table.
 */
export async function GET(request: Request) {
  if (!(await isAuthed()) && !isIngestAuthorised(request)) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? "200");
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.floor(rawLimit)) : 200;
  const clipKey = url.searchParams.get("clip_key")?.trim() ?? "";

  const store = await getStore();
  if (clipKey) {
    const review = await store.getReview(clipKey);
    return NextResponse.json({ ok: true, reviews: review ? [review] : [] });
  }

  const reviews = await store.listReviews(limit);
  return NextResponse.json({ ok: true, reviews });
}
