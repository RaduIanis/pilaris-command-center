import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tasks that are still pending, oldest first. Auth: Authorization: Bearer $INGEST_TOKEN. */
export async function GET(request: Request) {
  if (!process.env.INGEST_TOKEN) {
    return NextResponse.json(
      { ok: false, error: "INGEST_TOKEN is not set on the server" },
      { status: 500 },
    );
  }
  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const store = await getStore();
  const pending = await store.listPendingTasks();
  return NextResponse.json({
    tasks: pending.map((task) => ({
      id: task.id,
      body: task.body,
      created_at: task.created_at,
    })),
  });
}
