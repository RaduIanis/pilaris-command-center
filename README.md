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
# {"ok":true,"mode":"postgres","schema":"ready","counts":{"clips":7,"crons":10,"messages":0}}
```

First-run data is inserted only when the `clips` table is empty. It holds the real numbers reported on 2026-12-15: 7 clips from performance.csv with TikTok and Shorts views (Instagram views are `null` = no data yet), daily view totals per post date for 12-14 Dec, the 10 real cron jobs with no run history, the 14 Dec daily note, and Pilaris stats 60 users / 17 servers. There are no seeded chat messages, arena votes, ratings or job runs; those sections stay empty until real data arrives.

## Login

Open the app, enter `DASHBOARD_PASSWORD`. The server sets `pilaris_session`, an httpOnly, SameSite=Lax cookie with an HMAC-SHA256 signature and a 30-day expiry. Sign out with the button in the sidebar or the top bar.

## Ingest endpoint

```
POST /api/ingest
Authorization: Bearer $INGEST_TOKEN
Content-Type: application/json
```

The body accepts any subset of the keys below. Upserts are idempotent by id:

- `clips[]` - `id`, `platform` (`tiktok` | `youtube` | `instagram`), `url`, `thumbnail_url`, `hook`, `caption`, `posted_at` (ISO 8601), `views`, `likes`, `comments`, `format`, `duration` (seconds), `music`, `views_tt`, `views_shorts`, `views_ig`
  - `views_tt`, `views_shorts`, `views_ig` are the per-channel counts from performance.csv. Send a number, or `null` to mark "no data yet". When any of the three is sent, `views` (the clip total) is set to the sum of the known channel counts.
- `metrics[]` - `date` (`YYYY-MM-DD`), `platform`, `views`. Only send rows for days and channels you really have.
- `crons[]` - `id`, `name`, `cron`, `label`, `last_run`, `next_run`, `status` (`ok` | `failed` | `running` | `unknown`). `cron` is read as Europe/Bucharest time; when `next_run` is empty or in the past, the dashboard computes it from the cron pattern.
- `summary` - `{ "date": "YYYY-MM-DD", "text": "..." }` (`date` defaults to today, UTC)
- `reply` - `{ "thread_id": "main", "text": "..." }` (appears in the Chat thread as the assistant)
- `stats` - `{ "users": 60, "servers": 17 }` (optional extension used by the overview strip)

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
      "id": "clip_2026-12-15_1015",
      "hook": "aternos: 4 hours queue / pilaris: you are in",
      "posted_at": "2026-12-15T08:15:00Z",
      "format": "ArchivoBlack+mc2",
      "duration": 12,
      "views_tt": 320,
      "views_shorts": null,
      "views_ig": null
    }],
    "metrics": [
      { "date": "2026-12-15", "platform": "tiktok", "views": 410 },
      { "date": "2026-12-15", "platform": "youtube", "views": 250 }
    ],
    "crons": [{
      "id": "stats-sync",
      "last_run": "2026-12-15T20:35:00Z",
      "status": "ok"
    }],
    "summary": { "date": "2026-12-15", "text": "TikTok doubled yesterday." },
    "reply": { "thread_id": "main", "text": "Queued part 2 for 18:00." },
    "stats": { "users": 62, "servers": 18 }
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
       duration int, music text, rating int, tt_views int, shorts_views int, ig_views int,
       created_at timestamptz, updated_at timestamptz)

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
cp .env.local .env.local   # edit the values
npm run dev
```

Without `DATABASE_URL` the in-memory store is used, which is enough to see every screen.

## Deploy

Deploy with the Vercel CLI or the dashboard. Add the four env vars above, then deploy. No build step reads the database, so the deploy works before the env vars are set; the pages just fall back to the in-memory store.
