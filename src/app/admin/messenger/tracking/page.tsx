'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Battery,
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Smartphone
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';

interface TrackedUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: string;
  gps_tracking_enabled: boolean;
  activity_tracking_enabled: boolean;
  is_active: boolean;
  last_seen_at: string | null;
}

interface GpsLog {
  id: string;
  user_id: string;
  lat: number;
  lng: number;
  accuracy: number;
  speed: number;
  battery_pct: number;
  recorded_at: string;
}

interface DailyActivity {
  id: string;
  user_id: string;
  activity_date: string;
  total_screen_minutes: number;
  app_breakdown: Record<string, number>;
  source: string;
  updated_at: string;
}

function formatMins(mins: number): string {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function appBarColor(appName: string): string {
  const n = appName.toLowerCase();
  if (n.includes('instagram')) return 'bg-pink-500';
  if (n.includes('youtube')) return 'bg-red-600';
  if (n.includes('facebook')) return 'bg-blue-600';
  if (n.includes('whatsapp')) return 'bg-emerald-500';
  if (n.includes('snapchat')) return 'bg-amber-400';
  if (n.includes('chrome')) return 'bg-sky-500';
  if (n.includes('telegram')) return 'bg-cyan-500';
  if (n.includes('game')) return 'bg-purple-600';
  return 'bg-stone-600';
}

export default function AdminMessengerTrackingPage() {
  const [users, setUsers] = useState<TrackedUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [gpsLogs, setGpsLogs] = useState<GpsLog[]>([]);
  const [latestGps, setLatestGps] = useState<GpsLog | null>(null);
  const [dailyActivities, setDailyActivities] = useState<DailyActivity[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTelemetry = useCallback(async (uid?: string, dateVal?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (uid) params.set('userId', uid);
      if (dateVal) params.set('date', dateVal);
      const res = await fetch(`/api/messenger/telemetry?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setUsers(data.users || []);
      if (data.selectedUserId && !uid) setSelectedUserId(data.selectedUserId);
      setGpsLogs(data.gpsLogs || []);
      setLatestGps(data.latestGps || null);
      setDailyActivities(data.dailyActivities || []);
      setStorageWarning(data.storageHealth?.warning || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const selectedUser = users.find((u) => u.id === selectedUserId) || null;
  const todaySummary = dailyActivities[0] || null;

  const osmEmbedUrl = latestGps
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${latestGps.lng - 0.012}%2C${
        latestGps.lat - 0.012
      }%2C${latestGps.lng + 0.012}%2C${latestGps.lat + 0.012}&layer=mapnik&marker=${
        latestGps.lat
      }%2C${latestGps.lng}`
    : '';

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <MessengerSubNav version="1.2.0" />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-black">Supabase Cloud DB Required for Permanent GPS &amp; Activity History</p>
              <p className="mt-0.5 text-amber-900/90">{storageWarning}</p>
            </div>
          </div>
          <Link
            href="/admin/messenger/users"
            className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            Copy 1-Time Supabase SQL →
          </Link>
        </div>
      )}

      {/* Device Selector & Date Filter Bar */}
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Select Registered Device
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                loadTelemetry(e.target.value, dateFilter);
              }}
              className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-bold text-stone-900 outline-none focus:border-emerald-600"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} ({u.login_id}){' '}
                  {u.gps_tracking_enabled || u.activity_tracking_enabled ? '✓ Registered' : '(Not Registered)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              GPS History Date
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  loadTelemetry(selectedUserId, e.target.value);
                }}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 outline-none focus:border-emerald-600"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('');
                    loadTelemetry(selectedUserId, '');
                  }}
                  className="rounded-lg bg-stone-100 px-2.5 py-2 text-[11px] font-bold text-stone-600 hover:bg-stone-200"
                >
                  All
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/messenger/users"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-emerald-50"
          >
            <Smartphone className="h-3.5 w-3.5" /> Configure Registration
          </Link>
          <button
            type="button"
            onClick={() => loadTelemetry(selectedUserId, dateFilter)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#075E54] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#064C44]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Registration Status Badges for Selected Device */}
      {selectedUser && (
        <div className="mb-6 flex flex-wrap items-center gap-2.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
              selectedUser.gps_tracking_enabled
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-stone-200 text-stone-600'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            GPS Tracking: {selectedUser.gps_tracking_enabled ? 'REGISTERED & ACTIVE' : 'OFF (Not Registered)'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
              selectedUser.activity_tracking_enabled
                ? 'bg-violet-100 text-violet-800'
                : 'bg-stone-200 text-stone-600'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Social &amp; Screen Time: {selectedUser.activity_tracking_enabled ? 'REGISTERED & ACTIVE' : 'OFF (Not Registered)'}
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* LEFT COLUMN: GPS LOCATION & MOVEMENT HISTORY */}
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              <Navigation className="h-4 w-4 text-emerald-600" />
              Live GPS &amp; Movement History
            </h2>
            <span className="text-[11px] font-semibold text-stone-500">
              {gpsLogs.length} point(s) saved
            </span>
          </div>

          {latestGps ? (
            <>
              <div className="overflow-hidden rounded-xl border border-stone-200">
                <iframe
                  title="Latest Device GPS Map"
                  src={osmEmbedUrl}
                  className="h-56 w-full border-0"
                  loading="lazy"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/80 p-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-emerald-950">
                    Latest Pin: {latestGps.lat.toFixed(5)}, {latestGps.lng.toFixed(5)}
                  </p>
                  <p className="flex items-center gap-3 text-[11px] text-emerald-800">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {new Date(latestGps.recorded_at).toLocaleString()}
                    </span>
                    {latestGps.battery_pct >= 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Battery className="h-3 w-3" /> {latestGps.battery_pct}%
                      </span>
                    )}
                    <span>±{latestGps.accuracy}m</span>
                  </p>
                </div>
                <a
                  href={`https://www.google.com/maps?q=${latestGps.lat},${latestGps.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#075E54] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#064C44]"
                >
                  <ExternalLink className="h-3 w-3" /> Google Maps
                </a>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-stone-100 rounded-xl border border-stone-200">
                {gpsLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-stone-800">
                        {log.lat.toFixed(5)}, {log.lng.toFixed(5)}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        {new Date(log.recorded_at).toLocaleString()} • Accuracy ±{log.accuracy}m
                        {log.battery_pct >= 0 ? ` • Battery ${log.battery_pct}%` : ''}
                      </p>
                    </div>
                    <a
                      href={`https://www.google.com/maps?q=${log.lat},${log.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-50"
                    >
                      Map →
                    </a>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-8 text-center text-xs text-stone-500">
              {selectedUser?.gps_tracking_enabled
                ? 'No GPS pings recorded yet for this date. Once the registered phone opens SecureComm with Location allowed, movement points (≥50m or 10-min heartbeat) will appear here.'
                : 'GPS Tracking is disabled for this device. Enable "Register for GPS Tracking" under Mobiles & Desktops to start logging.'}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: DAILY SOCIAL ACTIVITY & SCREEN VIEW TIME SUMMARY */}
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              <Activity className="h-4 w-4 text-violet-600" />
              Daily Social &amp; Screen View Time Summary
            </h2>
            <span className="text-[11px] font-semibold text-stone-500">
              1 compact row / day
            </span>
          </div>

          {todaySummary ? (
            <>
              <div className="rounded-xl bg-violet-50/80 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">
                      Latest Daily Summary ({todaySummary.activity_date})
                    </p>
                    <p className="mt-1 text-2xl font-black text-violet-950">
                      {formatMins(todaySummary.total_screen_minutes)} Total Screen Time
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-violet-800 shadow-2xs">
                    {todaySummary.source === 'android_apk' ? 'Android UsageStats' : 'Web Active Time'}
                  </span>
                </div>

                {/* Per-App Visual Breakdown Bars */}
                <div className="mt-4 space-y-2.5">
                  {Object.entries(todaySummary.app_breakdown || {})
                    .sort((a, b) => b[1] - a[1])
                    .map(([appName, mins]) => {
                      const pct = Math.min(
                        100,
                        Math.max(4, Math.round((mins / Math.max(1, todaySummary.total_screen_minutes)) * 100))
                      );
                      return (
                        <div key={appName}>
                          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-stone-800">
                            <span>{appName}</span>
                            <span className="font-mono text-stone-600">{formatMins(mins)}</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                            <div
                              className={`h-full rounded-full ${appBarColor(appName)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* 14-Day History Table */}
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-stone-800">
                  <Calendar className="h-3.5 w-3.5 text-stone-500" />
                  Daily History (Stored in Supabase)
                </h3>
                <div className="max-h-64 overflow-y-auto divide-y divide-stone-100 rounded-xl border border-stone-200">
                  {dailyActivities.map((day) => {
                    const topApps = Object.entries(day.app_breakdown || {})
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 4)
                      .map(([k, v]) => `${k} ${formatMins(v)}`)
                      .join(' • ');
                    return (
                      <div key={day.id} className="px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-stone-900">{day.activity_date}</span>
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                            {formatMins(day.total_screen_minutes)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-stone-500">
                          {topApps || 'No app breakdown recorded'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-8 text-center text-xs text-stone-500">
              {selectedUser?.activity_tracking_enabled
                ? 'No daily screen-time summary synced yet. Install SecureComm APK v1.2.0 on the registered Android mobile and allow Usage Access once to view Instagram, YouTube, Facebook, WhatsApp & total daily screen time.'
                : 'Social & Screen Time Tracking is disabled for this device. Enable "Register for Social & Screen Time" under Mobiles & Desktops.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
