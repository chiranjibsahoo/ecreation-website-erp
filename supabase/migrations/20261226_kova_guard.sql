-- Optional dedicated Supabase migration for Kova (Personal Voice & Chat Twin) R&D expansion.
-- Note: Kova already persists seamlessly via messenger_daily_activity cloud vault out-of-the-box.

CREATE TABLE IF NOT EXISTS public.kova_device_configs (
  user_id TEXT PRIMARY KEY,
  assigned_by_admin BOOLEAN DEFAULT false,
  active BOOLEAN DEFAULT false,
  allow_user_toggle BOOLEAN DEFAULT true,
  kill_switch_locked BOOLEAN DEFAULT false,
  auto_reply_chats BOOLEAN DEFAULT true,
  auto_attend_calls BOOLEAN DEFAULT true,
  ring_delay_seconds INTEGER DEFAULT 8,
  active_window_start TEXT DEFAULT '',
  active_window_end TEXT DEFAULT '',
  preset TEXT DEFAULT 'meeting',
  tone TEXT DEFAULT 'warm_hinglish',
  persona_notes TEXT DEFAULT '',
  vip_bypass_user_ids JSONB DEFAULT '[]'::jsonb,
  blocked_prompt_attempts INTEGER DEFAULT 0,
  total_calls_handled INTEGER DEFAULT 0,
  total_chats_replied INTEGER DEFAULT 0,
  device_registered_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now(),
  updated_by TEXT DEFAULT 'admin'
);

CREATE TABLE IF NOT EXISTS public.kova_activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_display_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  peer_user_id TEXT DEFAULT '',
  peer_name TEXT DEFAULT '',
  incoming_text TEXT DEFAULT '',
  kova_reply TEXT DEFAULT '',
  transcript JSONB DEFAULT '[]'::jsonb,
  security_status TEXT DEFAULT 'clean',
  threat_flags JSONB DEFAULT '[]'::jsonb,
  duration_seconds INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '30 days')
);

CREATE INDEX IF NOT EXISTS idx_kova_logs_user_time
  ON public.kova_activity_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kova_logs_expires
  ON public.kova_activity_logs (expires_at);
