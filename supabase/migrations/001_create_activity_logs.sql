-- VOIDJUMP.IO Server-Side Activity Logging Schema (Supabase Free Tier)
-- Run this SQL in your Supabase Dashboard -> SQL Editor (or via `supabase db push`).

create extension if not exists pgcrypto;

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  timestamp timestamptz not null default now(),
  player_id text,
  player_name text,
  room_id text,
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb
);

comment on table public.activity_logs is
  'Server-side 24/7 gameplay, room, invite, and score telemetry written by the Render backend.';

-- Indexes for fast admin queries (list logs, filter by player, room, event_type, date range)
create index if not exists idx_activity_logs_timestamp
  on public.activity_logs (timestamp desc);

create index if not exists idx_activity_logs_player_name_lower
  on public.activity_logs (lower(player_name))
  where player_name is not null;

create index if not exists idx_activity_logs_player_id
  on public.activity_logs (player_id)
  where player_id is not null;

create index if not exists idx_activity_logs_room_id
  on public.activity_logs (room_id)
  where room_id is not null;

create index if not exists idx_activity_logs_event_type
  on public.activity_logs (event_type);

create index if not exists idx_activity_logs_event_data_gin
  on public.activity_logs using gin (event_data);

-- Security: enable Row Level Security so public browsers cannot read or tamper with activity_logs.
-- Your Render backend should use SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS safely on the server.
alter table public.activity_logs enable row level security;

-- Optional: ONLY if you intentionally choose to run the backend with SUPABASE_ANON_KEY instead of
-- SUPABASE_SERVICE_ROLE_KEY, uncomment the policies below. Using SUPABASE_SERVICE_ROLE_KEY is safer
-- because it prevents anyone with the public anon key from querying logs directly.
--
-- create policy "Allow server insert with anon key"
--   on public.activity_logs for insert
--   to anon
--   with check (true);
--
-- create policy "Allow server select with anon key"
--   on public.activity_logs for select
--   to anon
--   using (true);
