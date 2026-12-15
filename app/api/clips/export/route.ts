import { isAuthed } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { PLATFORMS } from "@/lib/types";

export const dynamic = "force-dynamic";

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * GET /api/clips/export (session)
 * CSV, one row per clip, one group of columns per channel.
 * Empty cell = no data yet (null).
 */
export async function GET() {
  if (!(await isAuthed())) {
    return new Response(JSON.stringify({ error: "unauthorised" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  const store = await getStore();
  const clips = await store.listClips();

  const header = [
    "id",
    "posted_at",
    "hook",
    "caption",
    "format",
    "duration_seconds",
    "total_views",
    ...PLATFORMS.flatMap((platform) => ["views", "likes", "comments", "shares", "saves"].map((metric) => `${platform}_${metric}`)),
    "rating",
    "arena_wins",
    "arena_losses",
    "video_url",
    "video_embed_url",
  ];

  const rows = clips.map((clip) =>
    [
      clip.id,
      clip.posted_at,
      clip.hook,
      clip.caption,
      clip.format,
      clip.duration,
      clip.views > 0 ? clip.views : null,
      ...PLATFORMS.flatMap((platform) => [
        clip.stats[platform].views,
        clip.stats[platform].likes,
        clip.stats[platform].comments,
        clip.stats[platform].shares,
        clip.stats[platform].saves,
      ]),
      clip.rating > 0 ? clip.rating : null,
      clip.wins,
      clip.losses,
      clip.video_url,
      clip.video_embed_url,
    ]
      .map(cell)
      .join(","),
  );

  const csv = [header.join(","), ...rows].join("\r\n") + "\r\n";
  const today = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pilaris-clips-${today}.csv"`,
      "cache-control": "no-store",
    },
  });
}
