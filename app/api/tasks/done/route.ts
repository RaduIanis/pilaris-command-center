import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Marks a task done. Auth: Authorization: Bearer $INGEST_TOKEN.
 * Body: { "id": 3, "result": "posted n14 on TikTok and Shorts" }. `result` is optional.
 * Idempotent: a second call keeps the first result and returns the same task with already_done: true.
 */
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

  const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  const rawId = record.id;
  const id =
    typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId.trim())
        : null;
  if (id === null) {
    return NextResponse.json({ ok: false, error: "id must be a positive integer" }, { status: 400 });
  }

  if (record.result !== undefined && record.result !== null && typeof record.result !== "string") {
    return NextResponse.json({ ok: false, error: "result must be a string" }, { status: 400 });
  }
  const rawResult = typeof record.result === "string" ? record.result.trim() : "";
  const result = rawResult.length > 0 ? rawResult.slice(0, 2000) : null;

  const store = await getStore();
  const outcome = await store.completeTask(id, result);
  if (!outcome.ok) {
    return NextResponse.json({ ok: false, error: "task not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    already_done: outcome.already,
    task: {
      id: outcome.task.id,
      body: outcome.task.body,
      status: outcome.task.status,
      result: outcome.task.result,
      created_at: outcome.task.created_at,
      done_at: outcome.task.done_at,
    },
  });
}
