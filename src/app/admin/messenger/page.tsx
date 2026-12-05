'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Laptop,
  Lock,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface AdminMessengerPayload {
  groups: {
    id: string;
    name: string;
    is_private: boolean;
    is_active: boolean;
    member_count: number;
  }[];
  users: {
    id: string;
    display_name: string;
    login_id: string;
    mobile_number: string;
    device_type: 'sim_mobile' | 'wifi_only' | 'desktop' | 'laptop';
    group_ids: string[];
    is_active: boolean;
    is_online: boolean;
  }[];
  settings: {
    app_name: string;
    app_version: string;
    max_devices: number;
    strict_group_isolation: boolean;
    e2ee_enabled: boolean;
    allow_audio_call: boolean;
    allow_video_call: boolean;
    allow_screen_share: boolean;
    allow_file_share: boolean;
    allow_group_merge: boolean;
    max_file_mb: number;
    release_notes: string;
  };
  downloads: {
    apkUrl: string;
    manifestUrl: string;
    appUrl: string;
  };
  stats: {
    totalDevices: number;
    maxDevices: number;
    activeDevices: number;
    simDevices: number;
    wifiOnlyDevices: number;
    desktopDevices: number;
    totalGroups: number;
    onlineNow: number;
  };
}

export default function AdminMessengerOverviewPage() {
  const [data, setData] = useState<AdminMessengerPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const groupMap = new Map((data?.groups || []).map((g) => [g.id, g.name]));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={data?.settings.app_version} />

      {loading && !data ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
          Loading SecureComm status...
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Device Capacity</span>
                <Users className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-stone-950">
                {data.stats.totalDevices} / {data.stats.maxDevices}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700">
                {data.stats.onlineNow} online • Expandable in Settings
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Mobiles &amp; Desktops</span>
                <Laptop className="h-4 w-4 text-violet-600" />
              </div>
              <p className="mt-2 text-lg font-black text-stone-950">
                {data.stats.simDevices} SIM • {data.stats.wifiOnlyDevices} Wi-Fi • {data.stats.desktopDevices} PC
              </p>
              <p className="mt-1 text-[11px] text-stone-500">
                Mobile APK + Desktop/Laptop PWA
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Private Groups</span>
                <Lock className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-emerald-700">
                {data.stats.totalGroups} Isolated
              </p>
              <p className="mt-1 text-[11px] text-stone-500">
                Strict group-wise user access
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Live OTA Version</span>
                <RefreshCw className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-black text-stone-950">v{data.settings.app_version}</p>
              <p className="mt-1 text-[11px] text-stone-500">
                Auto-syncs to APK, Mobile &amp; Desktop
              </p>
            </div>
          </div>

          {/* Direct Install & Distribution */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#075E54] to-[#0B3D38] p-6 text-white shadow-md">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00A884]">
                  <Smartphone className="h-6 w-6 text-white" />
                </div>
                <div>
                  <h2 className="text-base font-bold">Android Native App (.APK)</h2>
                  <p className="text-xs text-emerald-100/80">
                    Signed v2/v3 APK for SIM &amp; Wi-Fi-only mobiles with incoming call alerts
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <a
                  href={data.downloads.apkUrl}
                  download="ecreation-messenger.apk"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black text-[#075E54] shadow transition hover:bg-emerald-50"
                >
                  <Download className="h-4 w-4" />
                  Download Signed APK (v{data.settings.app_version})
                </a>
                <Link
                  href="/admin/messenger/settings"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  Device Add-on &amp; OTA
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-violet-200 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-800">
                  <Laptop className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-stone-950">Desktop, Laptop &amp; iOS PWA</h2>
                  <p className="text-xs text-stone-500">
                    Log in with any Desktop/Laptop ID (e.g. <code>desktop1</code>) and install as a standalone app.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link
                  href={data.downloads.appUrl}
                  target="_blank"
                  className="inline-flex items-center gap-2 rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-amber-400 hover:bg-stone-800"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open Desktop / Web App
                </Link>
                <Link
                  href="/admin/messenger/groups"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Manage Private Groups
                </Link>
              </div>
            </div>
          </div>

          {/* Authorized Roster & Capabilities */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-black text-stone-950">Authorized Mobiles &amp; Desktops</h3>
                <Link
                  href="/admin/messenger/users"
                  className="text-xs font-bold text-emerald-700 hover:underline"
                >
                  Manage Devices →
                </Link>
              </div>
              <div className="divide-y divide-stone-100">
                {data.users.map((u) => (
                  <div key={u.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-bold text-stone-900">{u.display_name}</p>
                      <p className="text-[11px] text-stone-500">
                        ID: <code className="font-mono text-stone-800">{u.login_id}</code>
                        {' • '}
                        {(u.group_ids || []).map((gid) => groupMap.get(gid) || gid).join(', ')}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        !u.is_active
                          ? 'bg-rose-100 text-rose-700'
                          : u.is_online
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {!u.is_active ? 'Disabled' : u.is_online ? 'Online' : 'Authorized'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-black text-stone-950">Security &amp; Calling Features</h3>
                <Link
                  href="/admin/messenger/settings"
                  className="text-xs font-bold text-emerald-700 hover:underline"
                >
                  Edit Toggles →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  { label: 'Group Privatization', on: data.settings.strict_group_isolation },
                  { label: 'AES-256-GCM E2EE', on: data.settings.e2ee_enabled },
                  { label: 'Audio Calling', on: data.settings.allow_audio_call },
                  { label: 'Front/Back Video Call', on: data.settings.allow_video_call },
                  { label: 'Desktop & Mobile Screen Share', on: data.settings.allow_screen_share },
                  { label: 'Multi-Way Group Merge', on: data.settings.allow_group_merge }
                ].map((feat) => (
                  <div
                    key={feat.label}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 font-semibold ${
                      feat.on
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : 'border-stone-200 bg-stone-50 text-stone-400'
                    }`}
                  >
                    {feat.on ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-stone-400" />
                    )}
                    <span>{feat.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[11px] text-amber-900">
                <PhoneCall className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Starter IDs: <code>phone1</code>, <code>phone2</code>, <code>phone3</code> (Wi-Fi), and{' '}
                  <code>desktop1</code> (Desktop/Laptop) — default password <code>1234</code>.
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          Unable to load SecureComm admin data. Please verify your admin session.
        </div>
      )}
    </div>
  );
}
