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

If `DATABASE_URL` is missing, or the database cannot be reached, the app falls back to an in-memory demo store. Every screen stays populated with seed data, but writes (ratings, votes, chat, ingest) only last as long as the server process. Set `DATABASE_URL` for real use.

The schema is created automatically on the first query. You can also call `/api/init` at any time:

```bash
curl -s https://your-app.vercel.app/api/init
# {"ok":true,"mode":"postgres","schema":"ready","counts":{"clips":6,"crons":5,"messages":3}}
```

Seed data (6 clips, 7 days of metrics, 5 jobs, 4 daily notes, 3 chat messages) is inserted only when the `clips` table is empty.

## Login

Open the app, enter `DASHBOARD_PASSWORD`. The server sets `pilaris_session`, an httpOnly, SameSite=Lax cookie with an HMAC-SHA256 signature and a 30-day expiry. Sign out with the button in the sidebar or the top bar.

## Ingest endpoint

```
POST /api/ingest
Authorization: Bearer $INGEST_TOKEN
Content-Type: application/json
```

The body accepts any subset of the keys below. Upserts are idempotent by id:

- `clips[]` - `id`, `platform` (`tiktok` | `youtube` | `instagram`), `url`, `thumbnail_url`, `hook`, `caption`, `posted_at` (ISO 8601), `views`, `likes`, `comments`, `format`, `duration` (seconds), `music`
- `metrics[]` - `date` (`YYYY-MM-DD`), `platform`, `views`
- `crons[]` - `id`, `name`, `cron`, `label`, `last_run`, `next_run`, `status` (`ok` | `failed` | `running`)
- `summary` - `{ "date": "YYYY-MM-DD", "text": "..." }` (`date` defaults to today, UTC)
- `reply` - `{ "thread_id": "main", "text": "..." }` (appears in the Chat thread as the assistant)
- `stats` - `{ "users": 412, "servers": 86 }` (optional extension used by the overview strip)

Only the fields you send are written. For an existing clip, the rating is never changed by ingest.

The response is a small report:

```json
{
  "ok": true,
  "report": {
    "clips": { "created": 0, "updated": 1 },
    "metrics": { "created": 3, "updated": 0 },
    "crons": { "created": 0, "updated": 0 },
    "summary": "created",
    "reply": { "id": 14 },
    "stats": true
  }
}
```

### Example curl

```bash
curl -X POST https://your-app.vercel.app/api/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "clips": [{
      "id": "clip_sky_part2",
      "platform": "tiktok",
      "url": "https://www.tiktok.com/@pilaris/video/sky-part2",
      "thumbnail_url": "https://example.com/thumb.jpg",
      "hook": "Part 2 of the sky island build",
      "caption": "We added the waterfall",
      "posted_at": "2026-12-14T16:00:00Z",
      "views": 12400,
      "likes": 1800,
      "comments": 96,
      "format": "Build timelapse",
      "duration": 31,
      "music": "C418 - Sweden"
    }],
    "metrics": [
      { "date": "2026-12-14", "platform": "tiktok", "views": 13820 },
      { "date": "2026-12-14", "platform": "youtube", "views": 3980 }
    ],
    "crons": [{
      "id": "clip-publisher",
      "name": "Clip publisher",
      "cron": "0 */4 * * *",
      "label": "Publish queued clips to every channel",
      "last_run": "2026-12-14T16:00:00Z",
      "next_run": "2026-12-14T20:00:00Z",
      "status": "ok"
    }],
    "summary": { "date": "2026-12-14", "text": "TikTok doubled yesterday." },
    "reply": { "thread_id": "main", "text": "Queued part 2 for 18:00." },
    "stats": { "users": 418, "servers": 87 }
  }'
```

Errors return `{ "ok": false, "error": "..." }` with status `400`, `401` or `500`.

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
       duration int, music text, rating int, created_at timestamptz, updated_at timestamptz)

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

The full SQL lives in `lib/schema.ts`.

## Local run

```bash
npm install
npm run dev
```

Without `DATABASE_URL` the demo store is used, which is enough to see every screen. Create a `.env.local` with the four variables above to use Postgres.

## Deploy

Deploy with the Vercel CLI or the dashboard, and add the four env vars above. No build step reads the database, so the deploy works before the env vars are set; the pages then fall back to the demo store.
