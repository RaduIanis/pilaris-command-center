import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/chat/pending (header x-ingest-token or ?token=)
 * Returns owner messages with status 'pending', oldest first:
 * { "messages": [{ "id": 12, "body": "...", "created_at": "2026-..." }] }
 */
export async function GET(request: Request) {
  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const store = await getStore();
  const messages = await store.listPendingChat();
  return NextResponse.json({ messages });
}
