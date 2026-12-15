import { NextResponse } from "next/server";
import { getStore, storeMode } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function run() {
  const store = await getStore();
  await store.init();
  const [clips, crons, chat, tasks] = await Promise.all([
    store.listClips(),
    store.listCrons(),
    store.listChat(0),
    store.listTasks(100),
  ]);

  return NextResponse.json({
    ok: true,
    mode: storeMode(),
    schema: "ready",
    counts: {
      clips: clips.length,
      crons: crons.length,
      messages: chat.length,
      tasks: tasks.length,
    },
  });
}

export async function GET() {
  return run();
}

export async function POST() {
  return run();
}
