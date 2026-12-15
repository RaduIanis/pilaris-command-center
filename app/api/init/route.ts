import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    hint: "POST with the owner session cookie or Bearer SESSION_SECRET to create the tables and seed data.",
  });
}

export async function POST(request: Request) {
  const bearer = request.headers.get("authorization") === `Bearer ${process.env.SESSION_SECRET ?? ""}` && Boolean(process.env.SESSION_SECRET);
  if (!bearer && !(await isAuthed())) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const store = await getStore();
  const [clips, crons, chat, tasks] = await Promise.all([
    store.listClips(),
    store.listCrons(),
    store.listChat(0),
    store.listTasks(100),
  ]);
  return NextResponse.json({
    ok: true,
    mode: process.env.DATABASE_URL ? "postgres" : "memory",
    counts: {
      clips: clips.length,
      crons: crons.length,
      messages: chat.length,
      tasks: tasks.length,
    },
  });
}
