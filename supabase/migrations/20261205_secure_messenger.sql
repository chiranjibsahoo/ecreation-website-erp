-- Ecreation SecureComm — Private Multi-Device (Mobile + Desktop/Laptop) E2EE Messenger & Group Privatization
-- Run in Supabase SQL Editor for durable cloud persistence

CREATE TABLE IF NOT EXISTS public.messenger_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_private BOOLEAN DEFAULT true,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messenger_users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  login_id TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  mobile_number TEXT DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'sim_mobile', -- 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop'
  group_ids JSONB DEFAULT '["grp-core"]'::jsonb,
  gps_tracking_enabled BOOLEAN DEFAULT false,
  activity_tracking_enabled BOOLEAN DEFAULT false,
  approval_status TEXT DEFAULT 'unlinked', -- 'unlinked' | 'pending' | 'approved' | 'rejected'
  bound_device_id TEXT DEFAULT '',
  bound_device_model TEXT DEFAULT '',
  bound_device_os TEXT DEFAULT '',
  pending_device_id TEXT DEFAULT '',
  pending_device_model TEXT DEFAULT '',
  pending_device_os TEXT DEFAULT '',
  approved_at TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Safe upgrade if table already existed from v1.0.0 / v1.1.0 / v1.2.0
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS group_ids JSONB DEFAULT '["grp-core"]'::jsonb;
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS gps_tracking_enabled BOOLEAN DEFAULT false;
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS activity_tracking_enabled BOOLEAN DEFAULT false;
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'unlinked';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS bound_device_id TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS bound_device_model TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS bound_device_os TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS pending_device_id TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS pending_device_model TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS pending_device_os TEXT DEFAULT '';
ALTER TABLE public.messenger_users
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.messenger_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL, -- 'grp:<groupId>' or 'dm:<minId>:<maxId>'
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT DEFAULT '',
  is_encrypted BOOLEAN DEFAULT true,
  message_type TEXT NOT NULL DEFAULT 'text', -- 'text' | 'image' | 'document' | 'system'
  file_name TEXT DEFAULT '',
  file_mime TEXT DEFAULT '',
  file_size BIGINT DEFAULT 0,
  file_data TEXT DEFAULT '',
  delivered_to JSONB DEFAULT '[]'::jsonb,
  read_by JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Safe upgrade if messenger_messages already existed
ALTER TABLE public.messenger_messages
  ADD COLUMN IF NOT EXISTS delivered_to JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.messenger_messages
  ADD COLUMN IF NOT EXISTS read_by JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messenger_messages_room_created
  ON public.messenger_messages (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.messenger_signals (
  id TEXT PRIMARY KEY,
  call_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  from_user_id TEXT NOT NULL,
  from_user_name TEXT NOT NULL,
  to_user_id TEXT NOT NULL, -- target user id or 'grp:<groupId>'
  signal_type TEXT NOT NULL, -- 'ring' | 'accept' | 'reject' | 'end' | 'offer' | 'answer' | 'ice' | 'merge_invite'
  call_mode TEXT NOT NULL DEFAULT 'audio', -- 'audio' | 'video' | 'group'
  payload JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messenger_signals_target_created
  ON public.messenger_signals (to_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.messenger_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  app_name TEXT NOT NULL DEFAULT 'Ecreation SecureComm',
  app_version TEXT NOT NULL DEFAULT '1.1.0',
  max_devices INTEGER DEFAULT 10,
  strict_group_isolation BOOLEAN DEFAULT true,
  e2ee_enabled BOOLEAN DEFAULT true,
  allow_audio_call BOOLEAN DEFAULT true,
  allow_video_call BOOLEAN DEFAULT true,
  allow_screen_share BOOLEAN DEFAULT true,
  allow_file_share BOOLEAN DEFAULT true,
  allow_group_merge BOOLEAN DEFAULT true,
  max_file_mb INTEGER DEFAULT 10,
  release_notes TEXT DEFAULT 'v1.1.0 — Desktop & Laptop support, expandable device capacity, and strict Group-Wise Privatization.',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Safe upgrade if messenger_settings already existed
ALTER TABLE public.messenger_settings
  ADD COLUMN IF NOT EXISTS max_devices INTEGER DEFAULT 10;
ALTER TABLE public.messenger_settings
  ADD COLUMN IF NOT EXISTS strict_group_isolation BOOLEAN DEFAULT true;

-- 6. GPS LOCATION HISTORY (Only for GPS-registered devices, distance-filtered for low bandwidth)
CREATE TABLE IF NOT EXISTS public.messenger_gps_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy DOUBLE PRECISION DEFAULT 0,
  speed DOUBLE PRECISION DEFAULT 0,
  battery_pct INTEGER DEFAULT -1,
  recorded_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messenger_gps_user_time
  ON public.messenger_gps_logs (user_id, recorded_at DESC);

-- 7. DAILY SOCIAL ACTIVITY & SCREEN VIEW TIME SUMMARY (1 compact row per device per day)
CREATE TABLE IF NOT EXISTS public.messenger_daily_activity (
  id TEXT PRIMARY KEY, -- '<userId>:<YYYY-MM-DD>'
  user_id TEXT NOT NULL,
  activity_date TEXT NOT NULL, -- 'YYYY-MM-DD'
  total_screen_minutes INTEGER DEFAULT 0,
  app_breakdown JSONB DEFAULT '{}'::jsonb, -- {"Instagram": 35, "YouTube": 48, "Facebook": 12, ...}
  source TEXT DEFAULT 'android_apk',
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messenger_activity_user_date
  ON public.messenger_daily_activity (user_id, activity_date DESC);

-- 8. WEB PUSH SUBSCRIPTIONS (Lock-screen notifications when app is closed — iPhone PWA, Android & Desktop)
CREATE TABLE IF NOT EXISTS public.messenger_push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messenger_push_user
  ON public.messenger_push_subscriptions (user_id);

-- Enable Row Level Security (only server-side service role accesses tables)
ALTER TABLE public.messenger_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_gps_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_daily_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messenger_push_subscriptions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.messenger_groups (id, name, description, is_private, is_active)
VALUES
  ('grp-core', 'Core Private Group', 'Primary private encrypted group for authorized mobiles & desktop.', true, true),
  ('grp-office', 'Office Desktop & Management', 'Private management group isolated from other groups.', true, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.messenger_settings (id, app_name, app_version, max_devices, strict_group_isolation)
VALUES ('default', 'Ecreation SecureComm', '1.1.0', 10, true)
ON CONFLICT (id) DO NOTHING;
