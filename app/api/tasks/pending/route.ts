import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/tasks/pending (header x-ingest-token or ?token=)
 * Returns tasks with status 'pending', oldest first:
 * { "tasks": [{ "id": 3, "body": "...", "status": "pending", "created_at": "2026-..." }] }
 */
export async function GET(request: Request) {
  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const store = await getStore();
  const tasks = await store.listPendingTasks();
  return NextResponse.json({ tasks });
}
