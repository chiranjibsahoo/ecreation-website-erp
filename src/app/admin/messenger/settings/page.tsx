'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface MessengerSettings {
  app_name: string;
  app_version: string;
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
    app_version: '1.0.0',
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

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/messenger/admin', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings(data.settings);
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
          `Saved! All connected mobile APKs & PWAs will automatically detect version v${settings.app_version} and prompt instant OTA refresh.`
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
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div>
              <h2 className="text-sm font-black text-stone-950">
                App Version, OTA Auto-Update &amp; Security Controls
              </h2>
              <p className="text-xs text-stone-500">
                Changes saved here apply immediately to all installed APK and PWA mobile apps.
              </p>
            </div>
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

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              Release Notes (Shown in Mobile Update Banner)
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
              { key: 'e2ee_enabled', label: 'End-to-End Encryption (AES-256-GCM)' },
              { key: 'allow_audio_call', label: 'Encrypted Audio Calls' },
              { key: 'allow_video_call', label: 'Front & Back Camera Video Calls' },
              { key: 'allow_screen_share', label: 'Live Screen Sharing' },
              { key: 'allow_file_share', label: 'Image & Document Sharing' },
              { key: 'allow_group_merge', label: '3-Way Group Call Merge' }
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

        {/* APK & PWA Distribution Column */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-[#075E54] p-5 text-white shadow-md">
            <div className="flex items-center gap-2.5">
              <Smartphone className="h-5 w-5 text-emerald-300" />
              <h3 className="text-sm font-black">Download Android APK</h3>
            </div>
            <p className="mt-2 text-xs text-emerald-100/85">
              Install directly on your 2–3 Android mobiles (both SIM and Wi-Fi-only phones). Supports
              automatic OTA updates without re-downloading the APK.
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

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Globe className="h-5 w-5 text-amber-600" />
              <h3 className="text-sm font-black text-stone-950">Install PWA App</h3>
            </div>
            <p className="mt-2 text-xs text-stone-500">
              For iPhone, Android Chrome, or Desktop: open the link below and select &ldquo;Install App&rdquo;
              or &ldquo;Add to Home Screen&rdquo;.
            </p>
            <div className="mt-4 space-y-2">
              <Link
                href={downloads.appUrl}
                target="_blank"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-stone-950 py-2.5 text-xs font-bold text-amber-400 hover:bg-stone-800"
              >
                <ExternalLink className="h-4 w-4" />
                Open /messenger PWA
              </Link>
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
              Zero-Leak Security Architecture
            </div>
            <p>
              • PBKDF2-SHA256 salted password hashes<br />
              • HMAC-SHA256 signed HttpOnly cookies<br />
              • AES-256-GCM end-to-end encrypted payloads<br />
              • No public signup • Blocked from search engines
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
