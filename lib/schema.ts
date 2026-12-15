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

-- Per-channel view counts. null means no number has arrived yet.
alter table clips add column if not exists tt_views integer;
alter table clips add column if not exists shorts_views integer;
alter table clips add column if not exists ig_views integer;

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

create index if not exists clips_posted_at_idx on clips (posted_at desc);
create index if not exists messages_thread_idx on messages (thread_id, id);
create index if not exists arena_votes_winner_idx on arena_votes (winner_id);
create index if not exists arena_votes_loser_idx on arena_votes (loser_id);
`;
