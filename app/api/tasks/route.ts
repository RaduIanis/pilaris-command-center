import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const url = new URL(request.url);
  const raw = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(200, Math.floor(raw)) : 50;
  const store = await getStore();
  const tasks = await store.listTasks(limit);
  return NextResponse.json({ ok: true, tasks });
}

export async function POST(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  let payload: { body?: unknown; text?: unknown };
  try {
    payload = (await request.json()) as { body?: unknown; text?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const raw = typeof payload.body === "string" ? payload.body : payload.text;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) {
    return NextResponse.json({ error: "body is required" }, { status: 400 });
  }
  if (body.length > 2000) {
    return NextResponse.json({ error: "body is too long (max 2000 characters)" }, { status: 400 });
  }
  const store = await getStore();
  const task = await store.addTask(body);
  return NextResponse.json({ ok: true, task }, { status: 201 });
}
