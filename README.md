# Pilaris Command Center

A small private dashboard for the Pilaris Minecraft hosting brand. It shows live promotion numbers, clips, scheduled jobs and a thread with the owner's assistant.

- Next.js (App Router) + TypeScript + Tailwind CSS
- Postgres for storage, `pg` driver, schema created on first request (idempotent)
- Single-password login with an httpOnly cookie signed by `SESSION_SECRET`
- Data is pushed in by an external assistant through `POST /api/ingest`

## Environment variables

| Name | Needed | What it does |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string (Neon or Vercel Postgres). Use a pooled URL. |
| `INGEST_TOKEN` | yes | Bearer token the assistant sends to `/api/ingest`. |
| `DASHBOARD_PASSWORD` | yes | The one password that opens the dashboard. |
| `SESSION_SECRET` | yes | Signs the session cookie. Use a long random string. |
| `PGSSL` | no | Set to `disable` only for a local Postgres without TLS. |

If `DATABASE_URL` is missing, or the database cannot be reached, the app falls back to an in-memory store. It loads the same data as the first-run seed (real Pilaris numbers, see below), but writes (ratings, votes, chat, ingest) only last as long as the server process. Set `DATABASE_URL` for real use.

The schema is created automatically on the first query. You can also call `/api/init` at any time:

```bash
curl -s https://your-app.vercel.app/api/init
```

First-run data is inserted only when the `clips` table is empty. It holds the real numbers reported on 2026-12-15: 7 clips from performance.csv with TikTok and Shorts views (Instagram views are `null` = no data yet), the 10 real cron jobs with no run history, the 14 Dec daily note, and Pilaris stats 60 users / 17 servers. There are no seeded chat messages, arena votes, ratings, job runs, likes, comments, shares, saves or account stats; those stay empty until real data arrives.

On every start, a backfill copies the legacy `tt_views`, `shorts_views` and `ig_views` columns into `clip_platform_stats` when that channel has no row yet. It is idempotent and never overwrites a value that exists.

## Login

Open the app, enter `DASHBOARD_PASSWORD`. The server sets `pilaris_session`, an httpOnly, SameSite=Lax cookie with an HMAC-SHA256 signature and a 30-day expiry. Sign out with the button in the sidebar or the top bar.

## Ingest endpoint

```
POST /api/ingest
Authorization: Bearer $INGEST_TOKEN
Content-Type: application/json
```

The body accepts any subset of the keys below. Upserts are idempotent by id:

- `clips[]` - `id`, `platform` (`tiktok` | `youtube` | `instagram`), `url`, `thumbnail_url`, `hook`, `caption`, `posted_at` (ISO 8601), `views`, `likes`, `comments`, `format`, `duration` (seconds), `music`, `views_tt`, `views_shorts`, `views_ig`, `stats[]`, `thumb_url`, `thumb_b64`, `thumb_mime`
  - `stats[]` - one entry per channel: `{ "platform": "tiktok" | "shorts" | "instagram", "views", "likes", "comments", "shares", "saves", "reach", "impressions" }`. Every metric is optional. A number sets it, `null` clears it to "no data yet", and an absent key leaves the stored value as it is. Platforms accept aliases: `tt` -> `tiktok`, `yt` / `youtube` / `youtube_shorts` -> `youtube`, `ig` -> `instagram`.
  - `views_tt`, `views_shorts`, `views_ig` still work and write the `views` metric of that channel. `views` (the clip total) is always re-synced to the sum of the known channel views after a channel write.
  - `thumb_url` - public `http(s)` URL of the thumbnail image. Stored as the clip thumbnail.
  - `thumb_b64` - base64 image (raw or a `data:` URL). JPEG, PNG or WebP, at most 1.5 MB. Stored as a `data:` URL. Optional `thumb_mime` overrides the detected type. If both `thumb_url` and `thumb_b64` are sent, `thumb_b64` wins. `thumb_url: null` or `""` clears the thumbnail.
  - `thumbnail_url` is still accepted as a direct field and skips the URL check.
- `accounts[]` - per-channel account totals: `{ "platform": "tiktok" | "shorts" | "instagram", "followers", "total_views", "total_likes" }`. Any subset of the three numbers; `null` clears a value.
- `metrics[]` - `date` (`YYYY-MM-DD`), `platform`, `views`. Still accepted, but the overview charts now come from clip stats by post date, not from this table.
- `crons[]` - `id`, `name`, `cron`, `label`, `last_run`, `next_run`, `status` (`ok` | `failed` | `running` | `unknown`). `cron` is read as Europe/Bucharest time; when `next_run` is empty or in the past, the dashboard computes it from the cron pattern.
- `summary` - `{ "date": "YYYY-MM-DD", "text": "..." }` (`date` defaults to today, UTC)
- `reply` - `{ "thread_id": "main", "text": "..." }` (appears in the Chat thread as the assistant)
- `stats` - `{ "users": 412, "servers": 86 }` (Pilaris brand stats shown on the overview)

Only the fields you send are written. For an existing clip, the rating is never changed by ingest.

The response is a small report:

```json
{
  "ok": true,
  "report": {
    "clips": { "created": 0, "updated": 1 },
    "clip_stats": 2,
    "accounts": { "created": 0, "updated": 1 },
    "metrics": { "created": 0, "updated": 0 },
    "crons": { "created": 0, "updated": 0 },
    "summary": null,
    "reply": null,
    "stats": false
  }
}
```

`clip_stats` counts the channel rows written (one per `stats[]` entry, plus one per legacy `views_*` field).

### Example curl

```bash
curl -X POST https://your-app.vercel.app/api/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "clips": [{
      "id": "clip_sky_part2",
      "hook": "Part 2 of the sky island build",
      "posted_at": "2026-12-14T16:00:00Z",
      "format": "Build timelapse",
      "duration": 31,
      "thumb_url": "https://raw.githubusercontent.com/RaduIanis/pilaris-command-center/main/thumbs/clip_sky_part2.jpg",
      "stats": [
        { "platform": "tiktok", "views": 12400, "likes": 1800, "comments": 96, "shares": 140, "saves": 220 },
        { "platform": "shorts", "views": 3980, "likes": 310, "comments": 12, "shares": 8, "saves": 0 },
        { "platform": "instagram", "views": 2100, "likes": 140, "comments": 3, "shares": 4, "saves": 25, "reach": 3200, "impressions": 4100 }
      ]
    }],
    "accounts": [
      { "platform": "tiktok", "followers": 5200, "total_views": 210000, "total_likes": 19000 },
      { "platform": "shorts", "followers": 880, "total_views": 41000, "total_likes": 2300 },
      { "platform": "instagram", "followers": 1400, "total_views": 18000, "total_likes": 900 }
    ],
    "summary": { "date": "2026-12-14", "text": "TikTok doubled yesterday." },
    "stats": { "users": 418, "servers": 87 }
  }'
```

Errors return `{ "ok": false, "error": "..." }` with status `400`, `401` or `500`.

## Thumbnails

Send one of:

1. `thumb_url` - a public `https://` image URL (for example a file in this repo under `thumbs/` served by GitHub raw, or any image host). This is the lightest option.
2. `thumb_b64` - the image bytes as base64, JPEG about 1080x1920 or 16:9, under 300 KB. Use this only when the image has no public URL.

The clip card shows the image in a 16:9 frame with `object-cover`, so the centre of a 9:16 frame is visible. When a clip has no image, or the URL fails to load, the card shows a clean "No thumbnail yet" placeholder. Channel badges (TT, Shorts, IG) appear for channels that have data, and an overlay shows the clip duration.

## Overview and clips

- Overview: total views, views per channel (TikTok, Shorts, Instagram) with followers / account totals, likes / comments / shares / saves totals, best hook, top 3 clips by views, views per day per channel and engagement (likes + comments) per day, both grouped by Europe/Bucharest post date. Jobs strip, Pilaris stats and the daily note stay at the bottom.
- Clips: one metric row per channel (views, likes, comments, shares, saves, engagement % = (likes + comments) / views), clip total and overall engagement, real thumbnail, rating, arena record. Filters: All / TikTok / Shorts / Instagram (only clips with data on that channel) and sort by Views, Engagement or Recent. Search matches the hook or format.
- A dash (—) always means "no data yet"; zero is only shown when a real zero was sent.

## Chat API

- `POST /api/chat` with `{ "text": "..." }` stores the owner message with status `open`. Requires the session cookie.
- `GET /api/chat?after=<last_id>` returns messages newer than that id. The chat view polls this every 10 seconds.

Assistant replies arrive through `/api/ingest` with the `reply` key and show up in the same thread.

## Rating and arena

- `POST /api/clips/:id/rating` with `{ "rating": 1..5 }` saves the rating per clip.
- `POST /api/arena/vote` with `{ "winner_id": "...", "loser_id": "..." }` stores one arena vote and returns the two updated clips with win/loss records.

## Schema

```sql
clips (id text pk, platform text, url text, thumbnail_url text, hook text, caption text,
       posted_at timestamptz, views int, likes int, comments int, format text,
       duration int, music text, rating int, tt_views int, shorts_views int, ig_views int,
       created_at timestamptz, updated_at timestamptz)

clip_platform_stats (clip_id text references clips(id) on delete cascade, platform text,
                     views int, likes int, comments int, shares int, saves int,
                     reach int, impressions int, updated_at timestamptz,
                     primary key (clip_id, platform))

account_stats (platform text pk, followers int, total_views int, total_likes int,
               updated_at timestamptz)

metrics (date date, platform text, views int, updated_at timestamptz,
         primary key (date, platform))

crons (id text pk, name text, cron text, label text, last_run timestamptz,
       next_run timestamptz, status text, updated_at timestamptz)

summaries (date date pk, text text, updated_at timestamptz)

messages (id bigserial pk, thread_id text, sender text check in ('owner','assistant'),
          text text, status text, created_at timestamptz)

arena_votes (id bigserial pk, winner_id text references clips(id),
             loser_id text references clips(id), created_at timestamptz)

job_runs (id bigserial pk, cron_id text, status text, output text, ran_at timestamptz)

brand_stats (id text pk, users int, servers int, updated_at timestamptz)
```

In `clip_platform_stats`, a `NULL` metric means "no data yet". Platform values are `tiktok`, `youtube` and `instagram` (`shorts` on ingest maps to `youtube`). The legacy columns `clips.tt_views`, `shorts_views` and `ig_views` are kept in sync from this table, so old readers still work.

The full SQL lives in `lib/schema.ts`.

## Local run

```bash
npm install
cp .env.local .env.local   # edit the values
npm run dev
```

Without `DATABASE_URL` the demo store is used, which is enough to see every screen.

## Deploy

Deploy with the Vercel CLI or the dashboard. Add the four env vars above, then deploy. No build step reads the database, so the deploy works before the env vars are set; the pages just fall back to the demo store. After a deploy that changes the schema, call `/api/init` once.
