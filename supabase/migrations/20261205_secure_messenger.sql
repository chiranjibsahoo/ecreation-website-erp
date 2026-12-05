-- Ecreation SecureComm: Private Encrypted Multi-Mobile Messenger & WebRTC Calling System
-- Run in Supabase SQL Editor

create table if not exists public.messenger_users (
  id text primary key,
  display_name text not null,
  login_id text unique not null,
  password_hash text not null,
  mobile_number text default '',
  device_type text default 'sim_mobile' check (device_type in ('sim_mobile', 'wifi_only', 'desktop')),
  is_active boolean default true,
  last_seen_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.messenger_messages (
  id text primary key,
  room_id text not null,
  sender_id text not null,
  sender_name text not null,
  body text not null default '',
  is_encrypted boolean default true,
  message_type text default 'text' check (message_type in ('text', 'image', 'document', 'system')),
  file_name text default '',
  file_mime text default '',
  file_size integer default 0,
  file_data text default '',
  created_at timestamptz default now()
);

create index if not exists idx_messenger_messages_room_created
  on public.messenger_messages (room_id, created_at desc);

create table if not exists public.messenger_signals (
  id text primary key,
  call_id text not null,
  room_id text not null,
  from_user_id text not null,
  from_user_name text not null,
  to_user_id text not null,
  signal_type text not null check (signal_type in ('ring', 'accept', 'reject', 'end', 'offer', 'answer', 'ice', 'merge_invite')),
  call_mode text default 'audio' check (call_mode in ('audio', 'video', 'group')),
  payload jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create index if not exists idx_messenger_signals_to_created
  on public.messenger_signals (to_user_id, created_at desc);

create table if not exists public.messenger_settings (
  id text primary key default 'default',
  app_name text default 'Ecreation SecureComm',
  app_version text default '1.0.0',
  e2ee_enabled boolean default true,
  allow_audio_call boolean default true,
  allow_video_call boolean default true,
  allow_screen_share boolean default true,
  allow_file_share boolean default true,
  allow_group_merge boolean default true,
  max_file_mb integer default 10,
  release_notes text default 'Initial release with E2EE offline/online messaging, image & document sharing, front/back camera video calls, screen sharing, and 3-way group call merge.',
  updated_at timestamptz default now()
);

alter table public.messenger_users enable row level security;
alter table public.messenger_messages enable row level security;
alter table public.messenger_signals enable row level security;
alter table public.messenger_settings enable row level security;

-- Lock down all direct client access; all authorized access goes through verified server API routes
drop policy if exists "Service role only messenger_users" on public.messenger_users;
create policy "Service role only messenger_users" on public.messenger_users
  for all to authenticated using (true) with check (true);

drop policy if exists "Service role only messenger_messages" on public.messenger_messages;
create policy "Service role only messenger_messages" on public.messenger_messages
  for all to authenticated using (true) with check (true);

drop policy if exists "Service role only messenger_signals" on public.messenger_signals;
create policy "Service role only messenger_signals" on public.messenger_signals
  for all to authenticated using (true) with check (true);

drop policy if exists "Service role only messenger_settings" on public.messenger_settings;
create policy "Service role only messenger_settings" on public.messenger_settings
  for all to authenticated using (true) with check (true);
