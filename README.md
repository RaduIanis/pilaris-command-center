# Pilaris Command Center

A small private dashboard for the Pilaris Minecraft hosting brand. It shows live promotion numbers and clips across TikTok, YouTube Shorts and Instagram, with a posting timeline for the day. There are two pages: Overview and Clips. The chat/task/schedule APIs remain for the assistant pipeline, but their old UI pages were removed.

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
| `LIVE_FEED_URL` | no | Overrides the live stats feed proxied by `/api/live`. Defaults to `https://stats.sneaky.cv/live.json`. |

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
- `funnel` - one daily conversion snapshot: `{ "users_total": 120, "users_with_server": 34, "servers_total": 41, "date": "2026-12-15" }`. `date` is optional (`YYYY-MM-DD`, defaults to today, Europe/Bucharest). All three counts are required non-negative integers, and `users_with_server` may not exceed `users_total`. Snapshots are upserted by date (one row per day; re-sending a date updates it), so sending the same day twice is safe. The overview shows the latest snapshot's conversion (`users_with_server / users_total`) plus a trend line from the history. Validation errors return `400` with `funnel: ...` and write nothing.
- `console` - live Pterodactyl panel numbers pushed from the VPS every 2 minutes (`scripts/console_push.sh`, root cron): `{ "users": 82, "servers": 31, "players": null, "captured_at": "2026-12-15T19:00:00Z" }`. `users`/`servers`/`players` are non-negative integers (`players` also accepts the `hosted_players` alias and may be `null` when player counts are not obtainable); at least one real count is required. `captured_at` is optional (defaults to ingest time). Every push updates `brand_stats` (so the KPI strip is live) and appends a `console_snapshots` row; the overview shows the latest snapshot with an "updated Xs ago" label and an hourly history chart (latest snapshot per hour), falling back to the saved brand stats with a "not connected yet" note when no push has landed. Validation errors return `400` with `console: ...`.
- `discord` - Discord join/leave tracking pushed from the VPS bot database: `{ "members": 65, "joins_today": 3, "leaves_today": 1, "days": [{ "date": "2026-12-15", "joins": 3, "leaves": 1 }], "recent_events": [{ "username": "ana", "event": "join", "at": "2026-12-15T09:00:00Z" }] }`. Counts are non-negative integers (`member_count` is accepted for `members`; `net_today` may be negative and is derived as `joins_today - leaves_today` when both are sent). `days` (alias `series`) holds real `YYYY-MM-DD` dates and is normalized to the last 14 days ending today (Europe/Bucharest), missing days as 0. `recent_events` (aliases `recent`/`events`) entries need `username`, `event` (`join` | `leave`) and an `at` timestamp; they are stored newest-first, max 10. Partial pushes merge into the previous snapshot (absent fields keep their old values). Validation errors return `400` with `discord: ...`.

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
    "stats": false,
    "funnel": null,
    "console": false,
    "discord": false
  }
}
```

`funnel` in the report is `"created"`, `"updated"`, or `null` (not sent).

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
    "stats": { "users": 418, "servers": 87 },
    "funnel": { "users_total": 418, "users_with_server": 96, "servers_total": 112 }
  }'
```

Errors return `{ "ok": false, "error": "..." }` with status `400`, `401` or `500`.

## Thumbnails

Send one of:

1. `thumb_url` - a public `https://` image URL (for example a file in this repo under `thumbs/` served by GitHub raw, or any image host). This is the lightest option.
2. `thumb_b64` - the image bytes as base64, JPEG about 1080x1920 or 16:9, under 300 KB. Use this only when the image has no public URL.

Manifest matching prefers the longest (most specific) matching key, and a manifest file stays with the creative it was made for: a newer clip that reuses an older hook prefix but diverges in its identifying text does not inherit the older clip's file (it falls back to its own stored/YouTube thumb or the placeholder until the manifest carries its own entry). The clip card shows the image in a 16:9 frame with `object-cover`, so the centre of a 9:16 frame is visible. When a clip has no image, or the URL fails to load, the card shows a branded placeholder (never a broken image), and an overlay shows the clip duration. The per-platform badges (TT / YT Shorts / IG) are shown in the stats table under the thumbnail.

## Overview and clips

- Overview (graph-first): a posting timeline for today (00:00-24:00 Europe/Bucharest; see "Posting timeline" below), an exact-number KPI strip (total views across all platforms, with the TikTok / Shorts / Instagram breakdown, today's total, likes, Pilaris users/servers), an interactive all-platform views chart (per-day grouped bars per platform or a stacked cumulative area over 7/14/30 days, with a toggleable platform legend and exact per-platform numbers in the tooltip; hover/tap/focus a point for the exact day), the best clip overall (by total views, with its per-platform split), and horizontal engagement bars for the top 5 clips by total views. Every numeric counter renders as an exact integer (never abbreviated) with rolling odometer digits that play on first load and roll per changed digit on every live update. Chart data comes from `lib/chartData.ts` (TikTok + Shorts + Instagram views per Bucharest post day, honest null gaps per platform).
- Clips: every clip card shows total views (the sum across TikTok + YouTube Shorts + Instagram) and cross-platform engagement, plus a per-platform table (TT / YT Shorts / IG rows: views, likes, comments, shares, saves, engagement % = (likes + comments) / views on that platform; exact rolling odometer numbers, `—` when a platform has no data). The gallery polls the live feed every 15s, opens sorted by Recent (newest first), filters by platform (All / TikTok / YouTube Shorts / Instagram), and can sort by total Views or Engagement; search matches the hook or format. Each card keeps the real thumbnail with a playable preview, Copy hook/caption buttons, a quick overall star rating and a Review button opening the detailed per-clip review drawer (see "Clip reviews" below); both work for live-only clips, not just saved ones. The arena toggle still pits two clips head to head (total views plus the per-platform split shown). Per-platform rows and totals come from `clipSummary` / `platformTotals` in `lib/stats.ts`.
- Posting timeline (`lib/schedule.ts`, `components/PostingTimeline.tsx`): video slots at 10:15, 13:05 and 19:40 Bucharest (one batch to TikTok + YouTube Shorts + Instagram) and smaller reddit slots at 10:25, 12:25 and 17:25. A video slot is completed when a clip posted today (from the live feed `taken_at` in Europe/Bucharest, or a saved clip) exists at/after the slot time minus 10 minutes and before the next video slot; reddit slots complete the same way from saved job runs whose cron_id mentions "reddit" (otherwise they are informational). Inside the 25-minute posting window an unmatched slot spins ("posting") and its segment highlights; completed dots glow. Tapping a dot shows its time, channels and the completed clip's hook. The now marker updates every minute.
- A dash (—) always means "no data yet"; zero is only shown when a real zero was sent.

## Console + Discord push (VPS)

`scripts/console_push.sh` runs on the panel VPS as root cron every 2 minutes (`/etc/cron.d/pilaris-console-push`, log `/var/log/console_push.log`). It reads `count(*)` from `panel.users`/`panel.servers` over the local MySQL socket (never exposed publicly), reads the Discord bot's SQLite (`discord_member_events` joins/leaves today + last 14 days + 10 recent events, and `discord_guild_stats.members`) from a read-only copy of `pilaris.db`, and POSTs one `{console, discord}` payload to `/api/ingest` with the `INGEST_TOKEN` from `/home/ubuntu/console_push.env` (mode 600, not in this repo). The overview's CONSOLE card shows the live users/servers with an "updated Xs ago" label plus an hourly history chart; the DISCORD card shows members, joins/leaves/net today, a 14-day joins-vs-leaves bar chart (tooltip only on hover/press/focus) and recent events. The bot (`src/database/schema.js` in the Pterodactyl server) creates `discord_member_events`/`discord_guild_stats` with `CREATE TABLE IF NOT EXISTS` and records joins/leaves plus `member.guild.memberCount` in `guildMemberAdd`/`guildMemberRemove` (seeded on ready), so tracking survives restarts.

## Live data

`GET /api/live` (session cookie) proxies `https://stats.sneaky.cv/live.json` (override with `LIVE_FEED_URL`), fetched fresh on every request with a 10 second timeout per attempt and `Cache-Control: no-store` on both sides. A timeout or network error is retried once (fresh connection, another 10s) before failing, so a slow cold start — which can exceed 5s — does not surface as a 502 flicker; a non-200 or invalid JSON answer fails at once. On success it returns `{ "ok": true, "feed": { ... }, "fetched_at": "..." }` where `feed` is the parsed upstream payload — every field optional, numbers as integers, missing values as `null`. When the source is unreachable, times out twice, returns non-200, or sends invalid JSON, it returns `502` with `{ "ok": false, "error": "..." }` (nothing stale is served). Without a session cookie it returns `401`.

The overview polls `/api/live` every 15 seconds (pausing while the tab is hidden, resuming immediately when it becomes visible again). After a failed poll it retries once after ~1.5s, then backs off exponentially — 10s, 20s, 40s, capped at 60s. The last good feed is always kept on screen: one or two failures keep the `live` badge, and only 3 consecutive failures switch it to `reconnecting · updated Ns ago`. The age always counts from the last successful fetch, never from a failed poll, and the badge has a fixed minimum width so the header does not jump when the text changes. A success returns the badge to `live · updated Ns ago` immediately. Saved numbers render immediately and are overridden by the first successful poll.

Merge precedence on the overview (live over saved, per field; saved rows are history and never rewritten):

- Views / likes / comments per channel come from the live item sums when the feed reports them — except Instagram, whose account-level `total_views` / `total_likes` win over its item sums.
- Instagram followers and account totals come from the live account fields. TikTok and YouTube have no account fields in the feed, so their saved values stand.
- Shares and saves always come from saved data (the feed reports neither).
- Live items are also folded into the saved clips (`mergeLiveIntoClips` in `lib/liveMerge.ts`, dates parsed in `lib/liveDates.ts`) for the home charts and KPI strip, the posting timeline, the best-clip panel, the engagement bars and the Clips gallery. Instagram items are dated by `taken_at` (falling back to the feed's Bucharest `local` time); TikTok items by their display date ("Dec 15, 1:11 PM", Bucharest wall time, year inferred as the most recent not-future candidate). YouTube items carry no date: they adopt the day of a dated TikTok/Instagram twin of the same creative first (a saved clip that received a dated item, a TikTok/Instagram pair, or a lone dated TikTok/Instagram item), then — when no dated twin explains them — of a confidently matched saved clip (by video id in the clip id/url, else an unambiguous title/hook text match, never a guessed reused hook prefix); a YouTube item matching nothing stays undated — visible in the gallery (at the end of Recent), excluded from day buckets rather than guessed. Anchoring an undated Short to a dated twin needs an overlap coefficient of at least 0.6 over at least 4 shared tokens and a 0.15 margin over the second-best twin, which merges short paraphrase titles ("aternos slept at midnight. pilaris does not." onto the "...never sleeps" TikTok/Instagram posts) without guessing ambiguous ones. The feed sometimes puts a Short's title sentence in the YouTube `id` field with no `title`; `parseLiveFeed` treats any non-token `id` as the title (no watch URL is built from it), and such items still group with their dated twins — or, unmatched, become their own cards with word-hash ids (`live-yt-<hash>`), never a blank card colliding with another. Unmatched new clips become in-memory clips with stable ids (`live-ig-<code>`, `live-yt-<id>`, `live-tt-<hash>`), grouped across platforms when they are clearly the same creative; TikTok synthetics have no link (the feed has none), Instagram/YouTube synthetics link to their canonical reel/Shorts URL. Matching is one-to-one per (clip, platform), closest in time wins, so reposts never double-count or lose views, and every feed item's views land on exactly one card. The Clips gallery polls `/api/live` the same way (instant fetch on mount, then every 15s) and opens on Recent order.

Animated numbers: every numeric counter on the dashboard uses `OdometerNumber` — one rolling 0-9 column per digit of the exact (comma-grouped, never abbreviated) value, rolling from 0 on load and per changed digit on every update (the transition is transform-only, so hundreds of columns on the Clips page stay smooth at 390px). Averages and percentages keep one rolling decimal digit (`decimals={1}`, e.g. funnel conversion, engagement, win rate). `prefers-reduced-motion` disables the roll.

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

There is no chat page in the UI anymore (it was removed together with the Schedule page; the nav has only Overview and Clips). These endpoints remain unchanged for the assistant pipeline.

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

- Command bar: `Ctrl + K` or `Cmd + K` (or the Search button in the sidebar) opens a palette that searches clips by hook, caption or format, jumps to Overview / Clips, starts the CSV export, and copies a clip's hook or caption. Arrow keys move, Enter runs, Esc closes.
- Copy buttons: every clip card has "Copy hook" and, when a caption exists, "Copy caption".
- CSV export: `GET /api/clips/export` (session cookie) downloads `pilaris-clips-<YYYY-MM-DD>.csv`, one row per clip. Columns: `id, posted_at, hook, caption, format, duration_seconds, total_views`, then `<channel>_views, <channel>_likes, <channel>_comments, <channel>_shares, <channel>_saves` for `tiktok`, `shorts` and `instagram`, then `rating, arena_wins, arena_losses, video_url, video_embed_url`. An empty cell means no data yet.
- Every counter on the dashboard (overview KPIs, chart readouts, clip cards, arena) rolls like an odometer when the page loads and whenever its digits change.

## Rating and arena

- `POST /api/clips/:id/rating` with `{ "rating": 1..5 }` saves the rating per clip.
- `POST /api/arena/vote` with `{ "winner_id": "...", "loser_id": "..." }` stores one arena vote and returns the two updated clips with win/loss records.

## Clip reviews

Each clip card has a quick overall star rating and a Review button. The drawer collects a 5-point star per category — Hook, Sound/Music, Visuals/Footage, Text/Font, Length/Pacing — plus a separate overall score and a free-text note ("what you liked / what to change"). There is one review per clip: saving again edits the same row, and the card shows the saved stars, the note and the last-updated time. Reviews persist in the `clip_reviews` Postgres table (created by the schema on first request; they survive redeploys). Like ingest, the memory fallback store keeps them only for the process lifetime when no `DATABASE_URL` is set.

- `POST /api/clips/:id/review` (session cookie) with `{ "hook": 1..5, "sound": 1..5, "visuals": 1..5, "text": 1..5, "pacing": 1..5, "overall": 1..5, "note": "..." }` (`*_score` spellings also accepted). `:id` is the saved clip id, or the stable live-feed id (`live-ig-Dg-SPZHsnli`, `live-yt-<id>`, `live-tt-<hash>`) for a clip that exists only in the live feed. Scores are integers 1..5; `null`/`0` clears a score, an absent key leaves the stored value alone (so the quick overall star never wipes categories or the note), and when no overall is sent it becomes the rounded average of the category scores. The note is trimmed, at most 2000 characters. At least one score or a non-empty note is required (`400` otherwise). The body may also carry snapshot fields the pipeline reads back — `title`, `platform` (`tiktok`/`youtube`/`instagram` or aliases), `platforms`, `posted_at` — which the dashboard sends automatically. For a saved clip, the overall also syncs to the existing `clips.rating` column used by the rating endpoint and arena. Response: `{ "ok": true, "review": { ... } }`.
- `GET /api/clips/reviews` reads the latest reviews for Buffy's clip pipeline, newest update first. Auth: the owner session cookie **or** `Authorization: Bearer $INGEST_TOKEN` (the same token as `/api/ingest`). Query: `?limit=200` (default 200, max 500) and `?clip_key=<key>` for one clip. Each entry has `clip_key`, `clip_id`, `title`, `platform`, `platforms`, `posted_at`, `hook_score`, `sound_score`, `visuals_score`, `text_score`, `pacing_score`, `overall_score`, `note`, `created_at`, `updated_at`:

```bash
curl -s -H "Authorization: Bearer $INGEST_TOKEN" \
  "https://your-app.vercel.app/api/clips/reviews?limit=50"
# {"ok":true,"reviews":[{"clip_key":"live-ig-Dg-SPZHsnli","clip_id":"live-ig-Dg-SPZHsnli",
#   "title":"aternos slept at midnight. pilaris never sleeps...","platform":"instagram",
#   "platforms":["tiktok","instagram"],"posted_at":"2026-12-15T14:50:00.000Z",
#   "hook_score":5,"sound_score":4,"visuals_score":3,"text_score":4,"pacing_score":5,
#   "overall_score":4,"note":"hook bun, muzica prea tare","created_at":"...","updated_at":"..."}]}
```

Reviews are never changed by `/api/ingest` (ingesting a clip keeps its review; a live-only clip ingested later under a saved id is matched by the pipeline via the stored `title`/`posted_at`).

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

clip_reviews (clip_key text pk, clip_id text, title text, platform text,
              platforms text, posted_at timestamptz,
              hook_score int, sound_score int, visuals_score int, text_score int,
              pacing_score int, overall_score int, note text,
              created_at timestamptz, updated_at timestamptz)

job_runs (id bigserial pk, cron_id text, status text, output text, ran_at timestamptz)

brand_stats (id text pk, users int, servers int, players int, source text,
             updated_at timestamptz)

funnel_snapshots (date date pk, users_total int, users_with_server int,
                   servers_total int, updated_at timestamptz)

console_snapshots (id bigserial pk, users int, servers int, players int,
                   captured_at timestamptz)

discord_stats (id text pk, members int, joins_today int, leaves_today int,
               net_today int, series text, recent_events text,
               updated_at timestamptz)

discord_daily (date date pk, joins int, leaves int, updated_at timestamptz)
```

In `clip_platform_stats`, a `NULL` metric means "no data yet". Platform values are `tiktok`, `youtube` and `instagram` (`shorts` on ingest maps to `youtube`). The legacy columns `clips.tt_views`, `shorts_views` and `ig_views` are kept in sync from this table, so old readers still work.

The full SQL lives in `lib/schema.ts`.

## Tests

```bash
npm test   # vitest run, no network, no database
```

The suite covers period bucketing and aggregation (day/week/month boundaries in Europe/Bucharest, views/likes/comments/average/best clip), funnel validation and conversion math (including divide-by-zero → "no data"), live feed parsing and merge precedence, the live upstream retry (one retry after a timeout/network error, none on non-200/invalid JSON) and the client poll threshold/backoff/age logic (1 failure keeps "live", 3 show "reconnecting", success resets, age counts from the last success), the count-direction/easing helpers, TikTok/Instagram live date parsing (Bucharest wall time, DST, year inference), folding live items into clips (id/title matching, YouTube dating via dated twins, undated items excluded from buckets, daily/per-platform day totals), the owner's real 2026-12-15 clip shapes on all three platforms (TikTok display dates, Instagram codes, the YouTube title-in-id shape, paraphrased Shorts anchoring, per-platform view accounting and newest-first Recent order), exact odometer digit columns for every dashboard counter (integer counters, one-decimal averages/percentages, digit-count growth), per-clip review validation/merging and memory-store persistence (one editable review per clip, quick-overall merge semantics), and memory-store regressions for ingest, chat replies and the task queue.

## Local run

```bash
npm install
cp .env.local .env.local   # edit the values
npm run dev
```

Without `DATABASE_URL` the demo store is used, which is enough to see every screen.

## Deploy

Deploy with the Vercel CLI or the dashboard. Add the four env vars above, then deploy. No build step reads the database, so the deploy works before the env vars are set; the pages just fall back to the demo store. After a deploy that changes the schema, call `/api/init` once.
