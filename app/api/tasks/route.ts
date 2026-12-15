import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Owner task queue (session auth). GET lists tasks, newest first; POST adds one pending task. */
export async function GET(request: Request) {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }
  const url = new URL(request.url);
  const raw = Number(url.searchParams.get("limit") ?? "30");
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(100, Math.floor(raw)) : 30;
  const store = await getStore();
  const tasks = await store.listTasks(limit);
  return NextResponse.json({ ok: true, tasks });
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

  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  const raw = record.body ?? record.text ?? record.task;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (body.length === 0) {
    return NextResponse.json({ ok: false, error: "body is required" }, { status: 400 });
  }
  if (body.length > 1000) {
    return NextResponse.json({ ok: false, error: "keep the task under 1000 characters" }, { status: 400 });
  }

  const store = await getStore();
  const task = await store.addTask(body);
  return NextResponse.json({ ok: true, task });
}
