import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { LIVE_FEED_URL, LIVE_FETCH_TIMEOUT_MS, parseLiveFeed } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/live (session cookie) — proxies the upstream live stats feed with
 * no caching on either side. Returns the parsed feed, or a clean 502 JSON
 * error when the source is unreachable, times out, or answers non-200.
 * LIVE_FEED_URL overrides the upstream URL (defaults to stats.sneaky.cv).
 */
export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const url = process.env.LIVE_FEED_URL ?? LIVE_FEED_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_FETCH_TIMEOUT_MS);

  try {
    const upstream = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { ok: false, error: `live source returned ${upstream.status}` },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }
    let payload: unknown;
    try {
      payload = await upstream.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "live source returned invalid JSON" },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }
    const feed = parseLiveFeed(payload);
    return NextResponse.json(
      { ok: true, feed, fetched_at: new Date().toISOString() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return NextResponse.json(
      { ok: false, error: timedOut ? "live source timed out" : "live source unavailable" },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  } finally {
    clearTimeout(timer);
  }
}
