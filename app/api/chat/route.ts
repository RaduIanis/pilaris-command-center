import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const url = new URL(request.url);
  const raw = Number(url.searchParams.get("after") ?? "0");
  const after = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  const store = await getStore();
  const messages = await store.listChat(after);
  return NextResponse.json({ messages });
}

export async function POST(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  let payload: { text?: unknown; body?: unknown };
  try {
    payload = (await request.json()) as { text?: unknown; body?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const raw = typeof payload.body === "string" ? payload.body : payload.text;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) {
    return NextResponse.json({ error: "body is required" }, { status: 400 });
  }
  if (body.length > 4000) {
    return NextResponse.json({ error: "body is too long (max 4000 characters)" }, { status: 400 });
  }
  const store = await getStore();
  const message = await store.addOwnerMessage(body);
  return NextResponse.json({ ok: true, message }, { status: 201 });
}
