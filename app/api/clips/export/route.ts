import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { bucharestToday } from "@/lib/format";
import { getStore } from "@/lib/store";
import { PLATFORMS, type Clip, type Platform } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHANNEL_COLUMN: Record<Platform, string> = {
  tiktok: "tiktok",
  youtube: "shorts",
  instagram: "instagram",
};

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function clipRow(clip: Clip): Array<string | number | null> {
  const row: Array<string | number | null> = [
    clip.id,
    clip.posted_at,
    clip.hook,
    clip.caption,
    clip.format,
    clip.duration,
    clip.views,
  ];
  for (const platform of PLATFORMS) {
    const metric = clip.stats[platform];
    row.push(metric.views, metric.likes, metric.comments, metric.shares, metric.saves);
  }
  row.push(clip.rating > 0 ? clip.rating : null, clip.wins, clip.losses, clip.video_url, clip.video_embed_url);
  return row;
}

const HEADER = [
  "id",
  "posted_at",
  "hook",
  "caption",
  "format",
  "duration_seconds",
  "total_views",
  ...PLATFORMS.flatMap((platform) => {
    const name = CHANNEL_COLUMN[platform];
    return [`${name}_views`, `${name}_likes`, `${name}_comments`, `${name}_shares`, `${name}_saves`];
  }),
  "rating",
  "arena_wins",
  "arena_losses",
  "video_url",
  "video_embed_url",
];

/** CSV of the clip table: one row per clip, metrics per channel. Empty cell = no data yet. Auth: session. */
export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  }

  const store = await getStore();
  const clips = await store.listClips();
  const lines = [HEADER.join(",")];
  for (const clip of clips) lines.push(clipRow(clip).map(cell).join(","));
  const csv = `${lines.join("\r\n")}\r\n`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pilaris-clips-${bucharestToday()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
