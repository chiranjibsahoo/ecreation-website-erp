'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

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
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedPwaLink, setCopiedPwaLink] = useState(false);

  const pwaFullUrl = 'https://ecreation.vercel.app/messenger';

  const copyPwaUrl = () => {
    navigator.clipboard?.writeText(pwaFullUrl);
    setCopiedPwaLink(true);
    setTimeout(() => setCopiedPwaLink(false), 2500);
  };

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        if (data.downloads) setDownloads(data.downloads);
      }
    })();
  }, []);

  const bumpPatchVersion = () => {
    const parts = settings.app_version.split('.').map((n) => parseInt(n, 10) || 0);
    while (parts.length < 3) parts.push(0);
    parts[2] += 1;
    setSettings({ ...settings, app_version: parts.join('.') });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    try {
      const res = await fetch('/api/messenger/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_settings', settings })
      });
      if (res.ok) {
        setSavedNotice(
          `Saved! Max Devices: ${settings.max_devices}. All connected Mobile APKs, PWAs & Desktops will auto-sync to v${settings.app_version}.`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version={settings.app_version} />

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
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> +0.0.1
                </button>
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
