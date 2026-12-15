import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { parseIngestBody } from "@/lib/ingest";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!process.env.INGEST_TOKEN) {
    return NextResponse.json(
      { ok: false, error: "INGEST_TOKEN is not set on the server" },
      { status: 500 },
    );
  }

  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON" }, { status: 400 });
  }

  const parsed = parseIngestBody(payload);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  try {
    const store = await getStore();
    const report = await store.ingest(parsed.body);
    return NextResponse.json({ ok: true, report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ingest failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: "use POST with a JSON body",
      example: {
        clips: [{ id: "clip_2026-12-15_1800", video_url: "https://client.sneaky.cv/clips/n14.mp4" }],
        reply: { text: "Queued for 18:00." },
      },
    },
    { status: 405 },
  );
}
