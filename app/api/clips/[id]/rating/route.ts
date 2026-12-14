import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  const rating =
    typeof payload === "object" && payload !== null && "rating" in payload
      ? (payload as { rating: unknown }).rating
      : null;

  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ ok: false, error: "rating must be 1 to 5" }, { status: 400 });
  }

  const store = await getStore();
  const clip = await store.rateClip(id, rating);
  if (!clip) {
    return NextResponse.json({ ok: false, error: "clip not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, clip });
}
