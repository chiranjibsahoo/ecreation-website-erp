'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Laptop,
  Lock,
  Monitor,
  Plus,
  ShieldAlert,
  Smartphone,
  Trash2,
  Wifi
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface GroupOption {
  id: string;
  name: string;
  is_private: boolean;
  is_active: boolean;
}

interface DeviceUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop';
  group_ids: string[];
  gps_tracking_enabled: boolean;
  activity_tracking_enabled: boolean;
  approval_status: 'unlinked' | 'pending' | 'approved' | 'rejected';
  bound_device_id: string;
  bound_device_model: string;
  bound_device_os: string;
  pending_device_id: string;
  pending_device_model: string;
  pending_device_os: string;
  approved_at: string | null;
  is_active: boolean;
  is_online: boolean;
  last_seen_at: string | null;
}

const EMPTY_FORM = {
  id: '',
  display_name: '',
  login_id: '',
  password: '',
  mobile_number: '',
  device_type: 'sim_mobile' as 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop',
  group_ids: ['grp-core'] as string[],
  gps_tracking_enabled: false,
  activity_tracking_enabled: false,
  is_active: true
};

export default function AdminMessengerUsersPage() {
  const [users, setUsers] = useState<DeviceUser[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [maxDevices, setMaxDevices] = useState(10);
  const [version, setVersion] = useState('1.1.0');
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
        const loadedGroups = (data.groups || []) as GroupOption[];
        setGroups(loadedGroups);
        setMaxDevices(data.settings?.max_devices || 10);
        setVersion(data.settings?.app_version || '1.1.0');
        setStorageWarning(data.storageHealth?.warning || null);
        if (loadedGroups.length > 0 && form.group_ids.length === 0) {
          setForm((prev) => ({ ...prev, group_ids: [loadedGroups[0].id] }));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleGroup = (gid: string) => {
    setForm((prev) => {
      const has = prev.group_ids.includes(gid);
      const next = has ? prev.group_ids.filter((id) => id !== gid) : [...prev.group_ids, gid];
      return { ...prev, group_ids: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/messenger/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert_user', user: form })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: 'err', text: data.error || 'Could not save device.' });
      } else {
        if (data.storageWarning) {
          setStorageWarning(data.storageWarning);
        }
        setStatusMsg({
          type: data.persistedToSupabase === false ? 'err' : 'ok',
          text:
            data.persistedToSupabase === false
              ? `Updated "${form.display_name}" in temporary memory only — run the Supabase SQL setup above so changes stay after refresh.`
              : form.id
              ? `Updated "${form.display_name}" permanently in Cloud DB.`
              : `Authorized new device "${form.display_name}" permanently in Cloud DB.`
        });
        if (data.user) {
          setUsers((prev) => {
            const exists = prev.some((u) => u.id === data.user.id);
            return exists
              ? prev.map((u) => (u.id === data.user.id ? data.user : u))
              : [...prev, data.user];
          });
        }
        setForm({
          ...EMPTY_FORM,
          group_ids: groups.length > 0 ? [groups[0].id] : ['grp-core']
        });
        await loadData();
      }
    } catch {
      setStatusMsg({ type: 'err', text: 'Network error while saving device.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (u: DeviceUser) => {
    setForm({
      id: u.id,
      display_name: u.display_name,
      login_id: u.login_id,
      password: '',
      mobile_number: u.mobile_number,
      device_type: u.device_type,
      group_ids: u.group_ids && u.group_ids.length > 0 ? u.group_ids : groups[0] ? [groups[0].id] : [],
      gps_tracking_enabled: Boolean(u.gps_tracking_enabled),
      activity_tracking_enabled: Boolean(u.activity_tracking_enabled),
      is_active: u.is_active
    });
    setStatusMsg(null);
  };

  const handleDelete = async (u: DeviceUser) => {
    if (!confirm(`Remove "${u.display_name}" from authorized devices?`)) return;
    const res = await fetch(`/api/messenger/admin?userId=${encodeURIComponent(u.id)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      setStatusMsg({ type: 'ok', text: `Removed "${u.display_name}".` });
      await loadData();
    }
  };

  const handleDeviceApproval = async (
    u: DeviceUser,
    action: 'approve_device' | 'reject_device' | 'unbind_device'
  ) => {
    setStatusMsg(null);
    const res = await fetch('/api/messenger/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, userId: u.id })
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: data.error || 'Action failed.' });
      return;
    }
    const label =
      action === 'approve_device'
        ? `Approved & bound "${u.display_name}" — GPS Tracking & Daily Social Activity auto-enabled!`
        : action === 'reject_device'
        ? `Rejected device request for "${u.display_name}".`
        : `Unbound "${u.display_name}" — next login will require Admin approval.`;
    setStatusMsg({ type: 'ok', text: label });
    await loadData();
  };

  const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));

  const renderDeviceIcon = (type: DeviceUser['device_type']) => {
    if (type === 'wifi_only') return <Wifi className="h-5 w-5" />;
    if (type === 'desktop') return <Monitor className="h-5 w-5" />;
    if (type === 'laptop') return <Laptop className="h-5 w-5" />;
    return <Smartphone className="h-5 w-5" />;
  };

  const deviceBadgeStyle = (type: DeviceUser['device_type']) => {
    if (type === 'wifi_only') return { label: 'Wi-Fi / No SIM', cls: 'bg-sky-100 text-sky-700' };
    if (type === 'desktop') return { label: 'Desktop PC', cls: 'bg-violet-100 text-violet-700' };
    if (type === 'laptop') return { label: 'Laptop', cls: 'bg-indigo-100 text-indigo-700' };
    return { label: 'SIM Mobile', cls: 'bg-emerald-100 text-emerald-700' };
  };

  const copySetupSql = () => {
    const sql = `CREATE TABLE IF NOT EXISTS public.messenger_groups (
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
  device_type TEXT NOT NULL DEFAULT 'sim_mobile',
  group_ids JSONB DEFAULT '["grp-core"]'::jsonb,
  is_active BOOLEAN DEFAULT true,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS group_ids JSONB DEFAULT '["grp-core"]'::jsonb;
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS gps_tracking_enabled BOOLEAN DEFAULT false;
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS activity_tracking_enabled BOOLEAN DEFAULT false;
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'unlinked';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS bound_device_id TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS bound_device_model TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS bound_device_os TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS pending_device_id TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS pending_device_model TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS pending_device_os TEXT DEFAULT '';
ALTER TABLE public.messenger_users ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS public.messenger_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT DEFAULT '',
  is_encrypted BOOLEAN DEFAULT true,
  message_type TEXT NOT NULL DEFAULT 'text',
  file_name TEXT DEFAULT '',
  file_mime TEXT DEFAULT '',
  file_size BIGINT DEFAULT 0,
  file_data TEXT DEFAULT '',
  delivered_to JSONB DEFAULT '[]'::jsonb,
  read_by JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.messenger_messages ADD COLUMN IF NOT EXISTS delivered_to JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.messenger_messages ADD COLUMN IF NOT EXISTS read_by JSONB DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS public.messenger_signals (
  id TEXT PRIMARY KEY,
  call_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  from_user_id TEXT NOT NULL,
  from_user_name TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  signal_type TEXT NOT NULL,
  call_mode TEXT NOT NULL DEFAULT 'audio',
  payload JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);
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
  release_notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.messenger_settings ADD COLUMN IF NOT EXISTS max_devices INTEGER DEFAULT 10;
ALTER TABLE public.messenger_settings ADD COLUMN IF NOT EXISTS strict_group_isolation BOOLEAN DEFAULT true;
INSERT INTO public.messenger_groups (id, name, description, is_private, is_active) VALUES
  ('grp-core', 'Core Private Group', 'Primary private encrypted group.', true, true),
  ('grp-office', 'Office Desktop & Management', 'Private management group.', true, true)
ON CONFLICT (id) DO NOTHING;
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
CREATE INDEX IF NOT EXISTS idx_messenger_gps_user_time ON public.messenger_gps_logs (user_id, recorded_at DESC);
CREATE TABLE IF NOT EXISTS public.messenger_daily_activity (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  activity_date TEXT NOT NULL,
  total_screen_minutes INTEGER DEFAULT 0,
  app_breakdown JSONB DEFAULT '{}'::jsonb,
  source TEXT DEFAULT 'android_apk',
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messenger_activity_user_date ON public.messenger_daily_activity (user_id, activity_date DESC);
CREATE TABLE IF NOT EXISTS public.messenger_push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messenger_push_user ON public.messenger_push_subscriptions (user_id);`;
    navigator.clipboard?.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 3000);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={version} />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-black">Cloud Database Setup Required for Permanent Saves</p>
              <p className="mt-0.5 text-amber-900/90">{storageWarning}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={copySetupSql}
            className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700"
          >
            {copiedSql ? 'Copied SQL! Paste in Supabase' : 'Copy 1-Time Supabase SQL'}
          </button>
        </div>
      )}

      {/* Device Capacity Bar */}
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-stone-900">
            Authorized Device Capacity: {users.length} / {maxDevices} Devices Used
          </p>
          <p className="text-[11px] text-stone-500">
            Supports SIM Mobiles, Wi-Fi-Only Mobiles, Desktop PCs &amp; Laptops. Need more than {maxDevices}?
          </p>
        </div>
        <Link
          href="/admin/messenger/settings"
          className="inline-flex shrink-0 items-center justify-center rounded-xl bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200"
        >
          + Expand Device Add-on Limit
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Add / Edit Authorized Device Form */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              {form.id ? <Edit3 className="h-4 w-4 text-emerald-600" /> : <Plus className="h-4 w-4 text-emerald-600" />}
              {form.id ? 'Edit Authorized Device' : 'Add Mobile / Desktop / Laptop'}
            </h2>
            {form.id && (
              <button
                type="button"
                onClick={() =>
                  setForm({ ...EMPTY_FORM, group_ids: groups[0] ? [groups[0].id] : ['grp-core'] })
                }
                className="text-xs font-semibold text-stone-500 hover:text-stone-900"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {statusMsg && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold ${
                statusMsg.type === 'ok'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Device / User Display Name</label>
              <input
                type="text"
                required
                value={form.display_name}
                onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                placeholder="e.g. Office Desktop, Manager Laptop, Mobile 4"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Device Type</label>
              <select
                value={form.device_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    device_type: e.target.value as 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop'
                  })
                }
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              >
                <option value="sim_mobile">SIM Mobile Phone</option>
                <option value="wifi_only">Wi-Fi Only / No SIM Mobile</option>
                <option value="desktop">Desktop Computer (Web / PWA)</option>
                <option value="laptop">Laptop Computer (Web / PWA)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                {form.device_type === 'sim_mobile'
                  ? 'Mobile Number (SIM)'
                  : 'Mobile Number / Device Tag (Optional)'}
              </label>
              <input
                type="text"
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
                placeholder={
                  form.device_type === 'sim_mobile'
                    ? '+91 98XXXXXXXX'
                    : 'Optional — leave blank for Wi-Fi / Desktop / Laptop'
                }
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Login ID (Unique)</label>
              <input
                type="text"
                required
                value={form.login_id}
                onChange={(e) => setForm({ ...form, login_id: e.target.value })}
                placeholder="e.g. phone4, desktop1, laptop_boss"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                Login Password {form.id ? '(Leave blank to keep current password)' : '(Required)'}
              </label>
              <input
                type="password"
                required={!form.id}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={form.id ? 'Enter new password to reset' : 'Create strong device password'}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            {/* Group-Wise Access Assignment */}
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  Allowed Private Group(s)
                </label>
                <Link
                  href="/admin/messenger/groups"
                  className="text-[11px] font-bold text-emerald-700 hover:underline"
                >
                  + New Group
                </Link>
              </div>
              <p className="mb-2 text-[10px] text-emerald-900/75">
                This device can ONLY connect with other devices inside the checked group(s).
              </p>
              <div className="space-y-1.5">
                {groups.map((g) => (
                  <label
                    key={g.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-stone-800 shadow-2xs"
                  >
                    <input
                      type="checkbox"
                      checked={form.group_ids.includes(g.id)}
                      onChange={() => toggleGroup(g.id)}
                      className="h-4 w-4 rounded accent-emerald-600"
                    />
                    <span className="flex-1 truncate">{g.name}</span>
                    {g.is_private && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                        Private
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>

            {/* Opt-In GPS & Daily Social Activity Registration */}
            <div className="space-y-2 rounded-xl border border-violet-200/80 bg-violet-50/50 p-3">
              <p className="text-xs font-bold text-violet-950">
                Optional Safety &amp; Activity Registration (Per-Device)
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-800">
                <input
                  type="checkbox"
                  checked={form.gps_tracking_enabled}
                  onChange={(e) => setForm({ ...form, gps_tracking_enabled: e.target.checked })}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Register for GPS Location Tracking (History in Supabase)
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-800">
                <input
                  type="checkbox"
                  checked={form.activity_tracking_enabled}
                  onChange={(e) => setForm({ ...form, activity_tracking_enabled: e.target.checked })}
                  className="h-4 w-4 rounded accent-violet-600"
                />
                Register for Daily Social &amp; Screen Time Summary (Instagram, YouTube, etc.)
              </label>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Device Authorized &amp; Active (uncheck to revoke access instantly)
            </label>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#075E54] py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#064C44] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {saving ? 'Encrypting & Saving...' : form.id ? 'Update Device Credentials' : 'Authorize Device'}
            </button>
          </form>
        </div>

        {/* Registered Devices List */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black text-stone-950">
              Configured Mobiles &amp; Desktops ({users.length})
            </h2>
            <span className="text-[11px] font-medium text-stone-500">
              Strict Group-Wise Privatization
            </span>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs text-stone-400">Loading devices...</p>
          ) : (
            <div className="space-y-3">
              {users.map((u) => {
                const badge = deviceBadgeStyle(u.device_type);
                return (
                  <div
                    key={u.id}
                    className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${badge.cls}`}>
                        {renderDeviceIcon(u.device_type)}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-stone-950">{u.display_name}</p>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              u.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {u.is_active ? (u.is_online ? 'Online' : 'Active') : 'Revoked'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-stone-600">
                          Login ID: <code className="rounded bg-white px-1.5 py-0.5 font-mono text-stone-900">{u.login_id}</code>
                          {u.mobile_number ? ` • ${u.mobile_number}` : ''}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {(u.group_ids || []).map((gid) => (
                            <span
                              key={gid}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              {groupNameMap.get(gid) || gid}
                            </span>
                          ))}
                          {u.gps_tracking_enabled && (
                            <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                              GPS Registered
                            </span>
                          )}
                          {u.activity_tracking_enabled && (
                            <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                              Screen-Time Active
                            </span>
                          )}
                        </div>

                        {/* Auto-Mapped Hardware Binding & Approval Status */}
                        <div className="mt-2 space-y-1.5 text-[11px]">
                          {u.approval_status === 'approved' && u.bound_device_id ? (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-emerald-900">
                              <span className="font-bold">✓ Approved &amp; Hardware Locked:</span>
                              <span>{u.bound_device_model || 'Bound Device'}</span>
                              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-700">
                                {u.bound_device_id}
                              </code>
                              <button
                                type="button"
                                onClick={() => handleDeviceApproval(u, 'unbind_device')}
                                className="ml-auto rounded bg-white px-2 py-0.5 text-[10px] font-bold text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                              >
                                Unbind
                              </button>
                            </div>
                          ) : u.approval_status === 'rejected' ? (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-800">
                              ✕ Device Rejected — Blocked from Messenger
                            </div>
                          ) : !u.pending_device_id ? (
                            <p className="text-[11px] italic text-stone-500">
                              Not linked yet — Waiting for user to download APK/PWA and sign in once for Admin Approval.
                            </p>
                          ) : null}

                          {u.pending_device_id && (
                            <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-amber-950">
                              <p className="font-black text-amber-900">
                                Pending Device Approval Request Detected
                              </p>
                              <p className="mt-0.5 text-[11px]">
                                <strong>Device:</strong> {u.pending_device_model} ({u.pending_device_os}) •{' '}
                                <strong>ID:</strong>{' '}
                                <code className="rounded bg-white px-1 py-0.5 font-mono text-[10px]">
                                  {u.pending_device_id}
                                </code>
                              </p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleDeviceApproval(u, 'approve_device')}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700"
                                >
                                  ✓ Approve &amp; Bind (+ Auto-Enable GPS &amp; Social)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeviceApproval(u, 'reject_device')}
                                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-rose-700"
                                >
                                  ✕ Reject
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        onClick={() => handleEdit(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-emerald-50 hover:text-emerald-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        onClick={() => handleDelete(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
