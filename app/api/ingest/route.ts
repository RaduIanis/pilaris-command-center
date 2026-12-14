import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { parseIngestBody } from "@/lib/ingest";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorised(request: Request): boolean {
  const expected = process.env.INGEST_TOKEN;
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length).trim();
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  if (!process.env.INGEST_TOKEN) {
    return NextResponse.json(
      { ok: false, error: "INGEST_TOKEN is not set on the server" },
      { status: 500 },
    );
  }

  if (!authorised(request)) {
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
        metrics: [{ date: "2026-12-14", platform: "tiktok", views: 12480 }],
        reply: { thread_id: "main", text: "Queued for 18:00." },
      },
    },
    { status: 405 },
  );
}
