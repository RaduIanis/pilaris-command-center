import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * POST /api/tasks/done (header x-ingest-token or ?token=)
 * Body: { "id": 3, "result": "text" }
 * Marks the task done and stores the result. Idempotent: the first result is kept;
 * a second call returns already_done: true and the same task.
 * Response: { ok, already_done, task: { id, body, status, result, created_at, done_at } }
 */
export async function POST(request: Request) {
  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  let payload: { id?: unknown; result?: unknown };
  try {
    payload = (await request.json()) as { id?: unknown; result?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const id = Number(payload.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "id must be a positive integer" }, { status: 400 });
  }
  const result = typeof payload.result === "string" ? payload.result.trim() : "";
  if (result.length > 8000) {
    return NextResponse.json({ error: "result is too long (max 8000 characters)" }, { status: 400 });
  }
  const store = await getStore();
  const outcome = await store.completeTask(id, result || null);
  if (outcome.kind === "not_found") {
    return NextResponse.json({ error: "task not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, already_done: outcome.already_done, task: outcome.task });
}
