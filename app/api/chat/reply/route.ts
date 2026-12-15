import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Buffy answers one owner message. Auth: Authorization: Bearer $INGEST_TOKEN.
 * Body: { "message_id": 12, "body": "reply text" }.
 * Idempotent: a second call for the same message_id returns the first reply and creates nothing.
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
  const rawId = record.message_id;
  const messageId =
    typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId.trim())
        : null;
  if (messageId === null) {
    return NextResponse.json({ ok: false, error: "message_id must be a positive integer" }, { status: 400 });
  }

  const body = typeof record.body === "string" ? record.body.trim() : "";
  if (body.length === 0) {
    return NextResponse.json({ ok: false, error: "body is required" }, { status: 400 });
  }
  if (body.length > 8000) {
    return NextResponse.json({ ok: false, error: "keep the reply under 8000 characters" }, { status: 400 });
  }

  const store = await getStore();
  const result = await store.replyToChat(messageId, body);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: "owner message not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    message_id: messageId,
    already_answered: result.already,
    reply: result.reply
      ? {
          id: result.reply.id,
          body: result.reply.body,
          created_at: result.reply.created_at,
          reply_to: result.reply.reply_to,
        }
      : null,
  });
}
