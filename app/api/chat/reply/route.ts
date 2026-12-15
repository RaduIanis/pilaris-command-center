import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * POST /api/chat/reply (header x-ingest-token or ?token=)
 * Body: { "message_id": 12, "body": "text" }
 * Inserts a Buffy message that replies to the owner message and marks it answered.
 * Idempotent: a second reply to the same message returns already_answered: true and
 * the first reply, with no new row.
 * Response: { ok, message_id, already_answered, reply: { id, body, created_at, reply_to } | null }
 */
export async function POST(request: Request) {
  if (!isIngestAuthorised(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  let payload: { message_id?: unknown; body?: unknown };
  try {
    payload = (await request.json()) as { message_id?: unknown; body?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const messageId = Number(payload.message_id);
  if (!Number.isInteger(messageId) || messageId <= 0) {
    return NextResponse.json({ error: "message_id must be a positive integer" }, { status: 400 });
  }
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!body) {
    return NextResponse.json({ error: "body is required" }, { status: 400 });
  }
  if (body.length > 8000) {
    return NextResponse.json({ error: "body is too long (max 8000 characters)" }, { status: 400 });
  }
  const store = await getStore();
  const outcome = await store.replyToChat(messageId, body);
  if (outcome.kind === "not_found") {
    return NextResponse.json({ error: "message not found" }, { status: 404 });
  }
  if (outcome.kind === "not_owner") {
    return NextResponse.json({ error: "message is not an owner message" }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    message_id: messageId,
    already_answered: outcome.already_answered,
    reply: outcome.reply
      ? {
          id: outcome.reply.id,
          body: outcome.reply.body,
          created_at: outcome.reply.created_at,
          reply_to: outcome.reply.reply_to,
        }
      : null,
  });
}
