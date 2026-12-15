export const BACKFILL_SQL = `
insert into clip_platform_stats (clip_id, platform, views)
select id, 'tiktok', tt_views from clips where tt_views is not null
on conflict (clip_id, platform) do update set views = excluded.views where clip_platform_stats.views is null;

insert into clip_platform_stats (clip_id, platform, views)
select id, 'youtube', shorts_views from clips where shorts_views is not null
on conflict (clip_id, platform) do update set views = excluded.views where clip_platform_stats.views is null;

insert into clip_platform_stats (clip_id, platform, views)
select id, 'instagram', ig_views from clips where ig_views is not null
on conflict (clip_id, platform) do update set views = excluded.views where clip_platform_stats.views is null;
`;

export const SCHEMA_SQL = `
create table if not exists clips (
  id text primary key,
  platform text not null default 'tiktok',
  url text,
  thumbnail_url text,
  hook text not null default '',
  caption text,
  posted_at timestamptz not null default now(),
  views integer not null default 0,
  likes integer not null default 0,
  comments integer not null default 0,
  format text,
  duration integer,
  music text,
  rating integer,
  tt_views integer,
  shorts_views integer,
  ig_views integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Legacy per-channel view shortcuts. null means no number has arrived yet.
alter table clips add column if not exists tt_views integer;
alter table clips add column if not exists shorts_views integer;
alter table clips add column if not exists ig_views integer;

-- Video preview. video_url is a public mp4; video_embed_url is an optional watch link.
alter table clips add column if not exists video_url text;
alter table clips add column if not exists video_embed_url text;

-- Per-channel numbers for one clip. Every metric is nullable: null = no data yet.
create table if not exists clip_platform_stats (
  clip_id text not null references clips(id) on delete cascade,
  platform text not null,
  views integer,
  likes integer,
  comments integer,
  shares integer,
  saves integer,
  reach integer,
  impressions integer,
  updated_at timestamptz not null default now(),
  primary key (clip_id, platform)
);

-- Account-level numbers per channel. Every metric is nullable.
create table if not exists account_stats (
  platform text primary key,
  followers integer,
  total_views integer,
  total_likes integer,
  updated_at timestamptz not null default now()
);

create table if not exists metrics (
  date date not null,
  platform text not null,
  views integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (date, platform)
);

create table if not exists crons (
  id text primary key,
  name text not null default '',
  cron text not null default '',
  label text not null default '',
  last_run timestamptz,
  next_run timestamptz,
  status text not null default 'ok',
  updated_at timestamptz not null default now()
);

create table if not exists summaries (
  date date primary key,
  text text not null,
  updated_at timestamptz not null default now()
);

create table if not exists messages (
  id bigserial primary key,
  thread_id text not null default 'main',
  sender text not null check (sender in ('owner', 'assistant')),
  text text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

-- Owner <-> Buffy chat thread. One row per message; a Buffy reply points at its owner message.
create table if not exists chat_messages (
  id bigserial primary key,
  role text not null check (role in ('owner', 'buffy')),
  body text not null,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'answered')),
  answered_at timestamptz,
  reply_to bigint references chat_messages(id) on delete set null
);

create index if not exists chat_messages_role_status_idx on chat_messages (role, status, id);
create unique index if not exists chat_messages_reply_to_uniq on chat_messages (reply_to) where reply_to is not null;

-- Short tasks the owner queues for Buffy.
create table if not exists tasks (
  id bigserial primary key,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  result text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index if not exists tasks_status_idx on tasks (status, id);

create table if not exists arena_votes (
  id bigserial primary key,
  winner_id text not null references clips(id) on delete cascade,
  loser_id text not null references clips(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists job_runs (
  id bigserial primary key,
  cron_id text not null,
  status text not null default 'ok',
  output text not null default '',
  ran_at timestamptz not null default now()
);

create table if not exists brand_stats (
  id text primary key,
  users integer not null default 0,
  servers integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Live console players/source pushed from the VPS (null = not obtainable yet).
alter table brand_stats add column if not exists players integer;
alter table brand_stats add column if not exists source text;

-- Every live console push (every 2 minutes from the VPS). The hourly
-- history chart buckets these to the latest snapshot per hour.
create table if not exists console_snapshots (
  id bigserial primary key,
  users integer,
  servers integer,
  players integer,
  captured_at timestamptz not null default now()
);

create index if not exists console_snapshots_captured_idx on console_snapshots (captured_at desc);

-- Latest Discord snapshot pushed from the VPS bot database.
-- series/recent_events are JSON text (validated by lib/discord.ts on ingest).
create table if not exists discord_stats (
  id text primary key,
  members integer,
  joins_today integer,
  leaves_today integer,
  net_today integer,
  series text not null default '[]',
  recent_events text not null default '[]',
  updated_at timestamptz not null default now()
);

-- Per-day Discord joins/leaves (last 14 days are upserted on every push).
create table if not exists discord_daily (
  date date primary key,
  joins integer not null default 0,
  leaves integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Daily conversion-funnel snapshots (accounts -> accounts with a server).
-- One row per date; ingest upserts by date.
create table if not exists funnel_snapshots (
  date date primary key,
  users_total integer not null,
  users_with_server integer not null,
  servers_total integer not null,
  updated_at timestamptz not null default now()
);

-- Owner's detailed star review of one clip (categories + overall + note).
-- clip_key is the saved clip id, or the stable live-feed id (live-ig-<code>,
-- live-yt-<id>, live-tt-<hash>) for clips that exist only in the live feed,
-- so there is deliberately no foreign key to clips. One row per clip: the
-- owner edits the same review. The overall also syncs to clips.rating for
-- saved clips (see POST /api/clips/:id/review).
create table if not exists clip_reviews (
  clip_key text primary key,
  clip_id text not null default '',
  title text not null default '',
  platform text,
  platforms text not null default '',
  posted_at timestamptz,
  hook_score integer,
  sound_score integer,
  visuals_score integer,
  text_score integer,
  pacing_score integer,
  overall_score integer,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists clip_reviews_updated_idx on clip_reviews (updated_at desc);

create index if not exists clips_posted_at_idx on clips (posted_at desc);
create index if not exists messages_thread_idx on messages (thread_id, id);
create index if not exists arena_votes_winner_idx on arena_votes (winner_id);
create index if not exists arena_votes_loser_idx on arena_votes (loser_id);
create index if not exists clip_platform_stats_platform_idx on clip_platform_stats (platform);

-- One-time copy of the old messages table into chat_messages (ids are kept).
insert into chat_messages (id, role, body, created_at, status, answered_at)
select m.id,
       case when m.sender = 'owner' then 'owner' else 'buffy' end,
       m.text,
       m.created_at,
       case when m.sender = 'owner' and m.status = 'open' then 'pending' else 'answered' end,
       case when m.sender = 'owner' and m.status = 'open' then null else m.created_at end
from messages m
where not exists (select 1 from chat_messages c where c.id = m.id)
  and not exists (select 1 from chat_messages c where c.body = m.text and c.created_at = m.created_at);

do $$
declare m bigint;
        s bigint;
        called boolean;
begin
  select coalesce(max(id), 0) into m from chat_messages;
  select last_value, is_called into s, called from chat_messages_id_seq;
  if (m > 0 and (not called or m > s)) then
    perform setval('chat_messages_id_seq', m, true);
  end if;
end $$;

${BACKFILL_SQL}
`;
