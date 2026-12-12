'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Send,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface DeviceVersionRow {
  id: string;
  display_name: string;
  login_id: string;
  device_type: string;
  bound_device_model: string;
  bound_device_os: string;
  installed_version: string;
  is_active: boolean;
  is_online: boolean;
  last_seen_at: string | null;
}

function isVersionUpToDate(installed: string, latest: string): boolean {
  if (!installed) return false;
  const pa = installed.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = latest.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return true;
    if ((pa[i] || 0) < (pb[i] || 0)) return false;
  }
  return true;
}

interface MessengerSettings {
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
}

export default function AdminMessengerSettingsPage() {
  const [settings, setSettings] = useState<MessengerSettings>({
    app_name: 'Ecreation SecureComm',
    app_version: '1.1.0',
    max_devices: 10,
    strict_group_isolation: true,
    e2ee_enabled: true,
    allow_audio_call: true,
    allow_video_call: true,
    allow_screen_share: true,
    allow_file_share: true,
    allow_group_merge: true,
    max_file_mb: 10,
    release_notes: ''
  });
  const [downloads, setDownloads] = useState({
    apkUrl: '/downloads/ecreation-messenger.apk',
    manifestUrl: '/messenger-manifest.webmanifest',
    appUrl: '/messenger'
  });
  const [devices, setDevices] = useState<DeviceVersionRow[]>([]);
  const [latestRelease, setLatestRelease] = useState('1.5.3');
  const [autoBumpOnSave, setAutoBumpOnSave] = useState(true);
  const [autoPushOnSave, setAutoPushOnSave] = useState(true);
  const [pushedIds, setPushedIds] = useState<Record<string, string>>({});
  const [pushingTarget, setPushingTarget] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedPwaLink, setCopiedPwaLink] = useState(false);

  const pwaFullUrl = 'https://ecreation.vercel.app/messenger';

  const copyPwaUrl = () => {
    navigator.clipboard?.writeText(pwaFullUrl);
    setCopiedPwaLink(true);
    setTimeout(() => setCopiedPwaLink(false), 2500);
  };

  const loadAdminData = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        if (data.downloads) setDownloads(data.downloads);
        if (Array.isArray(data.users)) setDevices(data.users);
        if (data.latestReleaseVersion) setLatestRelease(data.latestReleaseVersion);
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const bumpPatchVersion = () => {
    const parts = settings.app_version.split('.').map((n) => parseInt(n, 10) || 0);
    while (parts.length < 3) parts.push(0);
    parts[2] += 1;
    setSettings({ ...settings, app_version: parts.join('.') });
  };

  const handlePushOta = async (targetUserId?: string) => {
    setPushingTarget(targetUserId || 'all');
    try {
      const res = await fetch('/api/messenger/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_ota_update',
          ...(targetUserId ? { userIds: [targetUserId] } : {})
        })
      });
      if (res.ok) {
        const data = await res.json();
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const ids: string[] = Array.isArray(data.pushedUserIds) ? data.pushedUserIds : [];
        setPushedIds((prev) => {
          const next = { ...prev };
          for (const id of ids) next[id] = nowStr;
          return next;
        });
        setSavedNotice(
          `OTA Update v${data.version} pushed to ${data.pushedCount} device(s)! Status will auto-switch to "Up to Date" as soon as each device opens/updates.`
        );
      }
    } finally {
      setPushingTarget(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    try {
      const res = await fetch('/api/messenger/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_settings',
          settings,
          autoBump: autoBumpOnSave,
          autoPush: autoPushOnSave
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) {
          setSettings((prev) => ({ ...prev, ...data.settings }));
          setLatestRelease(data.settings.app_version);
        }
        const newVer = data.settings?.app_version || settings.app_version;
        setSavedNotice(
          `Saved & Released v${newVer}! ${
            data.pushedDevices > 0
              ? `Auto-pushed update notification to ${data.pushedDevices} active device(s).`
              : 'All connected Mobile APKs & PWAs will auto-sync.'
          }`
        );
        loadAdminData();
      }
    } finally {
      setSaving(false);
    }
  };

  const activeDevices = devices.filter((d) => d.is_active);
  const upToDateCount = activeDevices.filter((d) =>
    isVersionUpToDate(d.installed_version, latestRelease)
  ).length;
  const outdatedCount = activeDevices.length - upToDateCount;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={latestRelease} />

      {/* Always-Visible Latest Release Version & Fleet Sync Hero Banner */}
      <div className="mb-6 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-stone-950 via-[#0E2A24] to-[#075E54] p-4 text-white shadow-md sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
              <Rocket className="h-3 w-3" />
              Latest Production Release
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-2xl font-black tracking-tight text-white">
                SecureComm v{latestRelease}
              </h2>
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                Auto-Sync Enabled
              </span>
            </div>
            <p className="text-xs text-emerald-100/80">
              Any settings change automatically increments the release version &amp; pushes an OTA update to connected devices.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-xl bg-white/10 px-3.5 py-2 text-center backdrop-blur">
              <p className="text-[10px] font-bold uppercase text-emerald-200">Up to Date</p>
              <p className="text-lg font-black text-emerald-300">
                {upToDateCount} / {activeDevices.length}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2 text-center backdrop-blur">
              <p className="text-[10px] font-bold uppercase text-amber-200">Update Pending</p>
              <p className="text-lg font-black text-amber-300">{outdatedCount}</p>
            </div>
            <button
              type="button"
              disabled={pushingTarget !== null || outdatedCount === 0}
              onClick={() => handlePushOta()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-stone-950 shadow hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {pushingTarget === 'all' ? 'Pushing...' : 'Push Update to Outdated'}
            </button>
            <button
              type="button"
              onClick={loadAdminData}
              title="Refresh device versions"
              className="inline-flex items-center justify-center rounded-xl bg-white/15 p-2.5 text-white hover:bg-white/25 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Device-Wise App Version & Push Status Table */}
      <div className="mb-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              Device-Wise App Version &amp; OTA Push Status
            </h2>
            <p className="text-[11px] text-stone-500">
              Live installed version reported by each phone/desktop — updates automatically once a device upgrades.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-[11px] font-black text-emerald-900">
            Target: v{latestRelease}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">User / Device</th>
                <th className="px-3 py-3">Platform / OS</th>
                <th className="px-3 py-3">Installed Version</th>
                <th className="px-3 py-3">Latest Release</th>
                <th className="px-3 py-3">Push &amp; Update Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {activeDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-stone-500">
                    No active devices registered yet.
                  </td>
                </tr>
              ) : (
                activeDevices.map((dev) => {
                  const upToDate = isVersionUpToDate(dev.installed_version, latestRelease);
                  const pushedAt = pushedIds[dev.id];
                  return (
                    <tr key={dev.id} className="hover:bg-emerald-50/35">
                      <td className="px-4 py-3">
                        <p className="font-black text-stone-950">{dev.display_name}</p>
                        <p className="text-[10px] text-stone-500">
                          @{dev.login_id}
                          {dev.last_seen_at && (
                            <>
                              {' '}• Seen{' '}
                              {new Date(dev.last_seen_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </>
                          )}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-stone-700">
                        <p className="font-semibold">{dev.bound_device_os || dev.device_type}</p>
                        {dev.bound_device_model && (
                          <p className="truncate max-w-[180px] text-[10px] text-stone-400">
                            {dev.bound_device_model}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {dev.installed_version ? (
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black ${
                              upToDate
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            v{dev.installed_version}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-bold text-stone-500">
                            <Clock className="h-3 w-3" /> Not Synced Yet
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-stone-700">
                        v{latestRelease}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {upToDate ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            Up to Date
                          </span>
                        ) : pushedAt ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-900">
                            <Send className="h-3 w-3 text-indigo-600" />
                            Pushed at {pushedAt} • Waiting
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                            Update Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {upToDate ? (
                          <span className="text-[11px] font-bold text-emerald-700">Synced ✓</span>
                        ) : (
                          <button
                            type="button"
                            disabled={pushingTarget !== null}
                            onClick={() => handlePushOta(dev.id)}
                            className="inline-flex items-center gap-1 rounded-xl bg-stone-950 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                            {pushingTarget === dev.id ? 'Pushing...' : 'Push Update'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Settings Form */}
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-2"
        >
          <div className="border-b border-stone-100 pb-3">
            <h2 className="text-sm font-black text-stone-950">
              Device Add-on Capacity, Group Isolation &amp; OTA Controls
            </h2>
            <p className="text-xs text-stone-500">
              Scale beyond 3 mobiles anytime, enable Desktop/Laptop logins, and push instant OTA updates.
            </p>
          </div>

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">Messenger App Name</label>
              <input
                type="text"
                value={settings.app_name}
                onChange={(e) => setSettings({ ...settings, app_name: e.target.value })}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700">
                OTA Release Version (Visible in App)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.app_version}
                  onChange={(e) => setSettings({ ...settings, app_version: e.target.value })}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={bumpPatchVersion}
                  title="Increment patch version to trigger OTA auto-update"
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> +0.0.1
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-stone-600">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoBumpOnSave}
                    onChange={(e) => setAutoBumpOnSave(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  Auto-bump version on save
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPushOnSave}
                    onChange={(e) => setAutoPushOnSave(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  Auto-push update to all devices
                </label>
              </div>
            </div>
          </div>

          {/* Expandable Device Capacity Add-on */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <label className="block text-xs font-black text-amber-950">
                  Max Allowed Devices (Mobiles + Desktops + Laptops)
                </label>
                <p className="text-[11px] text-amber-900/80">
                  Start with 3 mobiles and add more slots anytime without reinstalling the app.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={3}
                  max={200}
                  value={settings.max_devices}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      max_devices: Math.min(200, Math.max(3, Number(e.target.value) || 3))
                    })
                  }
                  className="w-20 rounded-xl border border-amber-300 bg-white px-3 py-2 text-center font-mono text-xs font-black text-stone-950"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      max_devices: Math.min(200, (settings.max_devices || 10) + 5)
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" /> +5 Add-on
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              Release Notes (Shown in Mobile &amp; Desktop Update Banner)
            </label>
            <textarea
              rows={2}
              value={settings.release_notes}
              onChange={(e) => setSettings({ ...settings, release_notes: e.target.value })}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { key: 'strict_group_isolation', label: 'Strict Group-Wise Privatization' },
              { key: 'e2ee_enabled', label: 'End-to-End Encryption (AES-256-GCM)' },
              { key: 'allow_audio_call', label: 'Encrypted Audio Calls' },
              { key: 'allow_video_call', label: 'Front & Back Camera Video Calls' },
              { key: 'allow_screen_share', label: 'Live Screen Sharing (Mobile & PC)' },
              { key: 'allow_file_share', label: 'Image & Document Sharing' },
              { key: 'allow_group_merge', label: 'Multi-Way Group Call Merge' }
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-3 text-xs font-semibold text-stone-800"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings[item.key as keyof MessengerSettings])}
                  onChange={(e) =>
                    setSettings({ ...settings, [item.key]: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-emerald-600"
                />
              </label>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              Max Attachment Size (MB): {settings.max_file_mb} MB
            </label>
            <input
              type="range"
              min={1}
              max={25}
              value={settings.max_file_mb}
              onChange={(e) => setSettings({ ...settings, max_file_mb: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#075E54] px-6 py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#064C44] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Publishing OTA Settings...' : 'Save & Push OTA Update'}
          </button>
        </form>

        {/* APK, PWA & Desktop Distribution Column */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-[#075E54] p-5 text-white shadow-md">
            <div className="flex items-center gap-2.5">
              <Smartphone className="h-5 w-5 text-emerald-300" />
              <h3 className="text-sm font-black">Download Android APK</h3>
            </div>
            <p className="mt-2 text-xs text-emerald-100/85">
              Install on Android mobiles (SIM &amp; Wi-Fi-only). Automatically receives OTA updates.
            </p>
            <a
              href={downloads.apkUrl}
              download="ecreation-messenger.apk"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-black text-[#075E54] shadow transition hover:bg-emerald-50"
            >
              <Download className="h-4 w-4" />
              Download ecreation-messenger.apk
            </a>
          </div>

          <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Laptop className="h-5 w-5 text-violet-700" />
              <h3 className="text-sm font-black text-violet-950">Desktop &amp; Laptop App (Windows / Mac)</h3>
            </div>
            <p className="mt-2 text-xs text-violet-900/80">
              Open <code>/messenger</code> in Chrome or Edge on any authorized Desktop/Laptop and click{' '}
              <strong>Install App</strong> in the address bar for a dedicated standalone desktop window.
            </p>
            <Link
              href={downloads.appUrl}
              target="_blank"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-700 py-2.5 text-xs font-bold text-white hover:bg-violet-800"
            >
              <ExternalLink className="h-4 w-4" />
              Open Desktop / Laptop Messenger
            </Link>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Globe className="h-5 w-5 text-amber-600" />
              <h3 className="text-sm font-black text-stone-950">iPhone, Android &amp; Desktop PWA Link</h3>
            </div>
            <p className="mt-1.5 text-[11px] text-stone-500">
              iPhone Safari: <strong>Share → Add to Home Screen</strong> • Android/PC Chrome:{' '}
              <strong>Install App</strong>
            </p>
            <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2">
              <code className="flex-1 truncate font-mono text-[11px] font-bold text-stone-800">
                {pwaFullUrl}
              </code>
              <button
                type="button"
                onClick={copyPwaUrl}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-stone-950 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-stone-800 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                {copiedPwaLink ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <div className="mt-3 space-y-2">
              <a
                href={pwaFullUrl}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-black text-stone-950 shadow-xs transition hover:bg-amber-400"
              >
                <ExternalLink className="h-4 w-4" />
                Open &amp; Install PWA App
              </a>
              <a
                href={downloads.manifestUrl}
                download="messenger-manifest.webmanifest"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                Download PWA Manifest File
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-[11px] text-stone-600">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-stone-800">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Group Privatization Security
            </div>
            <p>
              • Server-enforced Group-Wise isolation<br />
              • PBKDF2-SHA256 salted password hashes<br />
              • AES-256-GCM end-to-end encrypted payloads<br />
              • No public signup • Hidden from search engines
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
