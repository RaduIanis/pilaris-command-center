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
curl -s -X POST https://your-app.vercel.app/api/init
# {"ok":true,"mode":"postgres","counts":{"clips":7,"crons":10,"messages":1,"tasks":0}}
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

- `clips[]` - `id`, `platform` (`tiktok` | `youtube` | `instagram`), `url`, `thumbnail_url`, `hook`, `caption`, `posted_at` (ISO 8601), `views`, `likes`, `comments`, `format`, `duration` (seconds), `music`, `views_tt`, `views_shorts`, `views_ig`, `stats[]`, `thumb_url`, `thumb_b64`, `thumb_mime`, `video_url`, `video_embed_url`
  - `stats[]` - one entry per channel: `{ "platform": "tiktok" | "shorts" | "instagram", "views", "likes", "comments", "shares", "saves", "reach", "impressions" }`. Every metric is optional. A number sets it, `null` clears it to "no data yet", and an absent key leaves the stored value as it is. Platforms accept aliases: `tt` -> `tiktok`, `yt` / `youtube` / `youtube_shorts` -> `youtube`, `ig` -> `instagram`.
  - `views_tt`, `views_shorts`, `views_ig` still work and write the `views` metric of that channel. `views` (the clip total) is always re-synced to the sum of the known channel views after a channel write.
  - `video_url` - public `http(s)` URL of an mp4 (range requests supported). When set, the clip card gets a play button and opens a native player. `null` clears it.
  - `video_embed_url` - optional public `http(s)` watch link (YouTube Shorts, TikTok, Instagram). When set, the player shows an "Open on …" link. `null` clears it.
  - `thumb_url` - public `http(s)` URL of the thumbnail image. Stored as the clip thumbnail.
  - `thumb_b64` - base64 image (raw or a `data:` URL). JPEG, PNG or WebP, at most 1.5 MB. Stored as a `data:` URL. Optional `thumb_mime` overrides the detected type. If both `thumb_url` and `thumb_b64` are sent, `thumb_b64` wins. `thumb_url: null` or `""` clears the thumbnail.
  - `thumbnail_url` is still accepted as a direct field and skips the URL check.
- `accounts[]` - per-channel account totals: `{ "platform": "tiktok" | "shorts" | "instagram", "followers", "total_views", "total_likes" }`. Any subset of the three numbers; `null` clears a value.
- `metrics[]` - `date` (`YYYY-MM-DD`), `platform`, `views`. Still accepted, but the overview charts now come from clip stats by post date, not from this table.
- `crons[]` - `id`, `name`, `cron`, `label`, `last_run`, `next_run`, `status` (`ok` | `failed` | `running` | `unknown`). `cron` is read as Europe/Bucharest time; when `next_run` is empty or in the past, the dashboard computes it from the cron pattern.
- `summary` - `{ "date": "YYYY-MM-DD", "text": "..." }` (`date` defaults to today, UTC)
- `reply` - `{ "text": "..." }`, optional `thread_id`: adds a Buffy message to the chat thread and attaches it to the oldest pending owner message, if there is one.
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
      "id": "clip_2026-12-14_1625",
      "video_url": "https://client.sneaky.cv/clips/n12.mp4",
      "thumb_url": "https://client.sneaky.cv/thumbs/n12.jpg"
    }],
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

- Overview: total views, views per channel (TikTok, Shorts, Instagram) with followers / account totals, likes / comments / shares / saves totals, best hook, top 3 clips by views, views per day per channel and engagement (likes + comments) per day, both grouped by Europe/Bucharest post date. Jobs strip, Pilaris stats, the daily note and the task queue stay at the bottom.
- Clips: one metric row per channel (views, likes, comments, shares, saves, engagement % = (likes + comments) / views), clip total and overall engagement, real thumbnail, rating, arena record. Filters: All / TikTok / Shorts / Instagram (only clips with data on that channel) and sort by Views, Engagement or Recent. Search matches the hook or format.
- A dash (—) always means "no data yet"; zero is only shown when a real zero was sent.

## Chat

The thread lives in the `chat_messages` table. Each row has `id`, `role` (`owner` | `buffy`), `body`, `created_at`, `status` (`pending` | `answered`), `answered_at` and `reply_to` (the id of the owner message a Buffy reply answers). Rows from the old `messages` table are copied once at start (ids are kept).

### Dashboard endpoints (session cookie)

`GET /api/chat?after=<last_id>` returns messages newer than `after`, oldest first:

```json
{
  "ok": true,
  "messages": [
    { "id": 12, "role": "owner", "body": "why is n14 not posted?", "created_at": "2026-12-15T07:20:01.000Z", "status": "pending", "answered_at": null, "reply_to": null },
    { "id": 13, "role": "buffy", "body": "Posted at 18:00. **Done.**", "created_at": "2026-12-15T07:20:40.000Z", "status": "answered", "answered_at": "2026-12-15T07:20:40.000Z", "reply_to": 12 }
  ]
}
```

`POST /api/chat` with the session cookie stores an owner message with status `pending`:

```json
{ "text": "why is n14 not posted?" }
```

`body` is accepted as an alias for `text`. Limits: 1 to 4000 characters. Response:

```json
{ "ok": true, "message": { "id": 12, "role": "owner", "body": "why is n14 not posted?", "created_at": "2026-12-15T07:20:01.000Z", "status": "pending", "answered_at": null, "reply_to": null } }
```

The Chat view polls `GET /api/chat?after=<last_id>` every 3 seconds. Owner messages sit on the right, Buffy messages on the left, times are Europe/Bucharest, and `**bold**`, `` `code` ``, fenced code blocks, `[text](https://…)` and bare `https://` links are rendered. While any owner message is `pending` the view shows "Buffy writing…". The sidebar shows an unread badge with the number of Buffy replies newer than the last message the owner has seen.

### Endpoints for the assistant (`Authorization: Bearer $INGEST_TOKEN`)

`GET /api/chat/pending` returns owner messages that still wait for an answer, oldest first:

```json
{
  "messages": [
    { "id": 12, "body": "why is n14 not posted?", "created_at": "2026-12-15T07:20:01.000Z" }
  ]
}
```

`POST /api/chat/reply` answers one owner message:

```json
{ "message_id": 12, "body": "Posted at 18:00. **Done.**" }
```

Response (`200`):

```json
{
  "ok": true,
  "message_id": 12,
  "already_answered": false,
  "reply": { "id": 13, "body": "Posted at 18:00. **Done.**", "created_at": "2026-12-15T07:20:40.000Z", "reply_to": 12 }
}
```

The owner message becomes `answered` with `answered_at` set. The call is idempotent: a second reply for the same `message_id` creates nothing and returns the first reply with `"already_answered": true` (a unique index on `reply_to` backs this up). `body` is 1 to 8000 characters. Errors: `400` for a bad `message_id` or empty `body`, `404` when the id is not an owner message, `401` without the token.

The `POST /api/ingest` key `reply: { "text": "..." }` still works. It adds a Buffy message and attaches it to the oldest pending owner message, if there is one.

## Tasks for Buffy

`tasks` holds short owner tasks: `id`, `body`, `status` (`pending` | `done`), `result`, `created_at`, `done_at`. The Overview page has a small "Queue a task for Buffy" panel with the list and the status (it polls every 5 seconds).

Dashboard endpoints (session cookie):

- `POST /api/tasks` with `{ "body": "post n14" }` adds a pending task. Response: `{ "ok": true, "task": { "id": 3, "body": "post n14", "status": "pending", "result": null, "created_at": "...", "done_at": null } }`. Limit: 1 to 2000 characters.
- `GET /api/tasks?limit=30` lists tasks, newest first: `{ "ok": true, "tasks": [ ... ] }`.

Assistant endpoints (`Authorization: Bearer $INGEST_TOKEN`):

- `GET /api/tasks/pending` returns pending tasks, oldest first:

```json
{ "tasks": [ { "id": 3, "body": "post n14", "created_at": "2026-12-15T07:21:00.000Z" } ] }
```

- `POST /api/tasks/done` finishes a task:

```json
{ "id": 3, "result": "posted n14 on TikTok and Shorts at 18:00" }
```

Response (`200`):

```json
{
  "ok": true,
  "already_done": false,
  "task": { "id": 3, "body": "post n14", "status": "done", "result": "posted n14 on TikTok and Shorts at 18:00", "created_at": "2026-12-15T07:21:00.000Z", "done_at": "2026-12-15T07:48:10.000Z" }
}
```

`result` is optional (up to 8000 characters). The call is idempotent: the first result is kept and a second call returns the same task with `"already_done": true`. `404` when the task id does not exist.

## Video preview

When a clip has `video_url`, its thumbnail shows a play button (on hover on desktop, always on touch screens). A click opens a lightbox with a native `<video controls playsinline preload="metadata">` player in a 9:16 frame, with the thumbnail as poster. There is no autoplay. The lightbox closes with X, a click on the dark background, or Esc, and never navigates away. If `video_embed_url` is set, the lightbox shows an "Open on TikTok / YouTube / Instagram" link under the player (the channel comes from the link host). Clips without `video_url` show only the thumbnail, with no play button.

## Clips extras

- Command bar: `Ctrl + K` or `Cmd + K` (or the Search button in the sidebar) opens a palette that searches clips by hook, caption or format, jumps to Overview / Clips / Schedule / Chat, starts the CSV export, and copies a clip's hook or caption. Arrow keys move, Enter runs, Esc closes.
- Copy buttons: every clip card has "Copy hook" and, when a caption exists, "Copy caption".
- CSV export: `GET /api/clips/export` (session cookie) downloads `pilaris-clips-<YYYY-MM-DD>.csv`, one row per clip. Columns: `id, posted_at, hook, caption, format, duration_seconds, total_views`, then `<channel>_views, <channel>_likes, <channel>_comments, <channel>_shares, <channel>_saves` for `tiktok`, `shorts` and `instagram`, then `rating, arena_wins, arena_losses, video_url, video_embed_url`. An empty cell means no data yet.
- Large totals on the Overview count up once when the page loads (reduced-motion settings turn this off).

## Rating and arena

- `POST /api/clips/:id/rating` with `{ "rating": 1..5 }` saves the rating per clip.
- `POST /api/arena/vote` with `{ "winner_id": "...", "loser_id": "..." }` stores one arena vote and returns the two updated clips with win/loss records.

## Schema

```sql
clips (id text pk, platform text, url text, thumbnail_url text, video_url text,
       video_embed_url text, hook text, caption text,
       posted_at timestamptz, views int, likes int, comments int, format text,
       duration int, music text, rating int, tt_views int, shorts_views int, ig_views int,
       created_at timestamptz, updated_at timestamptz)

clip_platform_stats (clip_id text references clips(id) on delete cascade, platform text,
                     views int, likes int, comments int, shares int, saves int,
                     reach int, impressions int, updated_at timestamptz,
                     primary key (clip_id, platform))

account_stats (platform text pk, followers int, total_views int, total_likes int,
               updated_at timestamptz)

chat_messages (id bigserial pk, role text check in ('owner','buffy'), body text,
               created_at timestamptz, status text check in ('pending','answered'),
               answered_at timestamptz, reply_to bigint references chat_messages(id))

tasks (id bigserial pk, body text, status text check in ('pending','done'),
       result text, created_at timestamptz, done_at timestamptz)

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
