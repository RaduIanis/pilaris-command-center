import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { fetchLiveFeedPayload, LIVE_FEED_URL, parseLiveFeed } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * GET /api/live (session cookie) — proxies the upstream live stats feed with
 * no caching on either side. Each upstream attempt times out after 10s and a
 * timeout/network error is retried once before failing, so one slow cold
 * start never surfaces as a 502 flicker. Returns the parsed feed, or a clean
 * 502 JSON error when the source is unreachable, times out, or answers
 * non-200/invalid JSON. LIVE_FEED_URL overrides the upstream URL (defaults
 * to stats.sneaky.cv).
 */
export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401, headers: NO_STORE });
  }

  const url = process.env.LIVE_FEED_URL ?? LIVE_FEED_URL;
  const result = await fetchLiveFeedPayload(url);

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 502, headers: NO_STORE });
  }

  const feed = parseLiveFeed(result.payload);
  return NextResponse.json(
    { ok: true, feed, fetched_at: new Date().toISOString() },
    { headers: NO_STORE },
  );
}
