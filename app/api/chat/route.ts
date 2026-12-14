import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawAfter = Number(url.searchParams.get("after") ?? "0");
  const after = Number.isFinite(rawAfter) && rawAfter > 0 ? Math.floor(rawAfter) : 0;

  const store = await getStore();
  const messages = await store.listMessages(after);
  return NextResponse.json({ ok: true, messages });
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

  const text =
    typeof payload === "object" && payload !== null && "text" in payload
      ? (payload as { text: unknown }).text
      : null;

  if (typeof text !== "string" || text.trim().length === 0) {
    return NextResponse.json({ ok: false, error: "text is required" }, { status: 400 });
  }

  if (text.length > 4000) {
    return NextResponse.json({ ok: false, error: "keep the message under 4000 characters" }, { status: 400 });
  }

  const store = await getStore();
  const message = await store.addMessage({
    threadId: "main",
    sender: "owner",
    text: text.trim(),
    status: "open",
  });

  return NextResponse.json({ ok: true, message });
}
