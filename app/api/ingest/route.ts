import { NextResponse } from "next/server";
import { isIngestAuthorised } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/ingest",
    hint: "POST JSON with header Authorization: Bearer <INGEST_TOKEN>.",
  });
}

export async function POST(request: Request) {
  if (!isIngestAuthorised(request)) {
    const header = request.headers.get("authorization") ?? "";
    const hint = header.startsWith("Bearer ")
      ? "Bad ingest token."
      : "Send header Authorization: Bearer <INGEST_TOKEN>, or ?token=<INGEST_TOKEN>.";
    return NextResponse.json({ error: "unauthorised", hint }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const store = await getStore();
  let result;
  try {
    result = await store.ingest(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid payload";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, ...result });
}
