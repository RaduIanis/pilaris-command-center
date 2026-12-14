import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readId(payload: unknown, key: string): string | null {
  if (typeof payload !== "object" || payload === null || !(key in payload)) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export async function POST(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON" }, { status: 400 });
  }

  const winnerId = readId(payload, "winner_id");
  const loserId = readId(payload, "loser_id");
  if (!winnerId || !loserId || winnerId === loserId) {
    return NextResponse.json(
      { ok: false, error: "winner_id and loser_id must be two different clips" },
      { status: 400 },
    );
  }

  const store = await getStore();
  const saved = await store.recordVote(winnerId, loserId);
  if (!saved) {
    return NextResponse.json({ ok: false, error: "vote could not be saved" }, { status: 400 });
  }

  const [winner, loser] = await Promise.all([store.getClip(winnerId), store.getClip(loserId)]);
  return NextResponse.json({ ok: true, winner, loser });
}
