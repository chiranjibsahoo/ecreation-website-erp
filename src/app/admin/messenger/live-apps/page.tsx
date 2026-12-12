'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  BarChart3,
  Clock,
  Layers,
  PieChart as PieChartIcon,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';
import { formatMinuteOfDay, parseAppBreakdown } from '@/lib/messenger/activityHelpers';

interface TrackedUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: string;
  activity_tracking_enabled: boolean;
  is_active: boolean;
  last_seen_at: string | null;
}

interface DailyActivityRow {
  id: string;
  user_id: string;
  activity_date: string;
  total_screen_minutes: number;
  app_breakdown: Record<string, number>;
  source: string;
  updated_at: string;
}

const SLICE_PALETTE = [
  '#EC4899', // pink - Instagram
  '#EF4444', // red - YouTube
  '#10B981', // emerald - WhatsApp / SecureComm
  '#3B82F6', // blue - Facebook
  '#8B5CF6', // violet - Meesho / Games
  '#F59E0B', // amber - Snapchat
  '#06B6D4', // cyan - Telegram / Chrome
  '#F97316', // orange
  '#14B8A6', // teal
  '#6366F1'  // indigo
];

function getAppHexColor(name: string, fallbackIdx: number): string {
  const n = name.toLowerCase();
  if (n.includes('instagram')) return '#EC4899';
  if (n.includes('youtube')) return '#EF4444';
  if (n.includes('whatsapp')) return '#10B981';
  if (n.includes('facebook')) return '#2563EB';
  if (n.includes('meesho')) return '#9333EA';
  if (n.includes('snapchat')) return '#F59E0B';
  if (n.includes('chrome') || n.includes('browser')) return '#0EA5E9';
  if (n.includes('securecomm')) return '#059669';
  if (n.includes('telegram')) return '#06B6D4';
  return SLICE_PALETTE[fallbackIdx % SLICE_PALETTE.length];
}

function formatMins(mins: number): string {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function AdminLiveAppsPage() {
  const [users, setUsers] = useState<TrackedUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [activities, setActivities] = useState<DailyActivityRow[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredApp, setHoveredApp] = useState<string | null>(null);
  const [liveAutoRefresh, setLiveAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [todayIso, setTodayIso] = useState('');

  useEffect(() => {
    const now = new Date();
    setTodayIso(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`
    );
  }, []);

  const loadLiveToday = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/messenger/telemetry?mode=report&range=daily', {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      const loadedUsers = (data.users || []) as TrackedUser[];
      const loadedActs = (data.activities || []) as DailyActivityRow[];
      setUsers(loadedUsers);
      setActivities(loadedActs);
      setStorageWarning(data.storageHealth?.warning || null);

      setSelectedUserId((prev) => {
        if (prev && loadedUsers.some((u) => u.id === prev)) return prev;
        // Prefer first user with today's activity, else first active user
        if (loadedActs[0]?.user_id) return loadedActs[0].user_id;
        return loadedUsers[0]?.id || '';
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLiveToday();
  }, [loadLiveToday]);

  useEffect(() => {
    if (!liveAutoRefresh) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') loadLiveToday();
    }, 15000);
    return () => clearInterval(t);
  }, [liveAutoRefresh, loadLiveToday]);

  const selectedUser = users.find((u) => u.id === selectedUserId) || null;
  const todayRow = useMemo(
    () => activities.find((a) => a.user_id === selectedUserId) || null,
    [activities, selectedUserId]
  );

  const parsedToday = useMemo(
    () => parseAppBreakdown(todayRow?.app_breakdown),
    [todayRow]
  );

  const appSlices = useMemo(() => {
    const entries = Object.entries(parsedToday.apps).sort((a, b) => b[1] - a[1]);
    const sumApps = entries.reduce((acc, [, m]) => acc + m, 0);
    const total = Math.max(1, todayRow?.total_screen_minutes || sumApps);
    return entries.map(([name, mins], idx) => ({
      name,
      mins,
      pct: Math.max(1, Math.round((mins / total) * 100)),
      color: getAppHexColor(name, idx),
      openTime: formatMinuteOfDay(parsedToday.timings[name]?.openMin),
      closeTime: formatMinuteOfDay(parsedToday.timings[name]?.closeMin)
    }));
  }, [parsedToday.apps, parsedToday.timings, todayRow]);

  const totalTodayMins = useMemo(() => {
    const sumApps = appSlices.reduce((acc, s) => acc + s.mins, 0);
    return Math.max(todayRow?.total_screen_minutes || 0, sumApps);
  }, [todayRow, appSlices]);

  // Determine Currently Open Live App
  const liveOpenApp = useMemo(() => {
    if (parsedToday.currentApp) return parsedToday.currentApp;
    if (parsedToday.hasHourlyData) {
      const hours = Object.keys(parsedToday.hourly)
        .map(Number)
        .sort((a, b) => b - a);
      for (const hr of hours) {
        const topInHr = Object.entries(parsedToday.hourly[hr] || {}).sort((a, b) => b[1] - a[1])[0];
        if (topInHr) return topInHr[0];
      }
    }
    return appSlices[0]?.name || null;
  }, [parsedToday, appSlices]);

  const liveAppSlice = useMemo(
    () => (liveOpenApp ? appSlices.find((s) => s.name === liveOpenApp) || null : null),
    [appSlices, liveOpenApp]
  );

  const isRecentlySynced = useMemo(() => {
    if (!todayRow?.updated_at) return false;
    return Date.now() - Date.parse(todayRow.updated_at) <= 12 * 60_000;
  }, [todayRow]);

  const filteredTableApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return appSlices;
    return appSlices.filter((s) => s.name.toLowerCase().includes(q));
  }, [appSlices, searchQuery]);

  // Build SVG Donut Chart arcs (stroke-dasharray on r=64 circle, circumference = 2 * PI * 64 ≈ 402.12)
  const donutSegments = useMemo(() => {
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    const sum = Math.max(
      1,
      appSlices.reduce((acc, s) => acc + s.mins, 0)
    );
    let offset = 0;
    return appSlices.map((slice) => {
      const length = (slice.mins / sum) * circumference;
      const seg = {
        ...slice,
        dashArray: `${Math.max(2, length - 1.5)} ${circumference}`,
        dashOffset: -offset
      };
      offset += length;
      return seg;
    });
  }, [appSlices]);

  const activeHoverSlice = hoveredApp
    ? appSlices.find((s) => s.name === hoveredApp) || null
    : null;

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
      <MessengerSubNav version="1.5.4" />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-black">Supabase Cloud DB Required</p>
              <p className="mt-0.5 text-amber-900/90">{storageWarning}</p>
            </div>
          </div>
        </div>
      )}

      {/* Top Live Control Header */}
      <div className="mb-5 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-stone-950 via-[#0C2621] to-[#075E54] p-4 text-white shadow-lg sm:mb-6 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/40">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              Live App Monitor • Today ({todayIso || 'Today'})
            </div>
            <h1 className="mt-2 text-lg font-black tracking-tight sm:text-2xl">
              Live Open App &amp; Today&apos;s Usage Breakdown
            </h1>
            <p className="mt-0.5 text-xs text-emerald-100/80">
              See which app is open right now, all apps opened today, interactive Pie Chart &amp; live table.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/messenger/social-report"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-stone-950 shadow hover:bg-amber-300"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Date-Wise Reports →
            </Link>
          </div>
        </div>

        {/* Device Selector & Live Controls */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2 rounded-xl bg-white/10 px-3 py-2 backdrop-blur sm:max-w-md">
            <Smartphone className="h-4 w-4 shrink-0 text-amber-300" />
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full bg-transparent text-xs font-bold text-white outline-none [&>option]:text-stone-900"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} (@{u.login_id})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLiveAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
                liveAutoRefresh
                  ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50'
                  : 'bg-white/10 text-white/70'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${liveAutoRefresh ? 'animate-pulse text-emerald-300' : ''}`} />
              {liveAutoRefresh ? 'Live 15s' : 'Paused'}
            </button>
            <button
              type="button"
              onClick={loadLiveToday}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#00A884] px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-[#008F6F] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-800">
            <span>{isRecentlySynced ? 'Live Open App' : 'Last Active App'}</span>
            <span className={`h-2.5 w-2.5 rounded-full ${isRecentlySynced ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'}`} />
          </div>
          <p className="mt-1.5 truncate text-lg font-black text-emerald-950 sm:text-xl">
            {liveOpenApp || 'No Activity'}
          </p>
          <p className="mt-0.5 truncate text-[11px] font-semibold text-emerald-700">
            {todayRow?.updated_at
              ? `Synced ${new Date(todayRow.updated_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}`
              : 'Waiting for device sync'}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Today Screen Time</span>
            <Clock className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-1.5 text-xl font-black text-stone-950 sm:text-2xl">
            {formatMins(totalTodayMins)}
          </p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            {todayRow?.source === 'android_apk' ? 'Android APK (All Apps)' : todayRow ? 'iOS/Web (SecureComm)' : 'Today'}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Apps Opened Today</span>
            <Layers className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-xl font-black text-stone-950 sm:text-2xl">{appSlices.length}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">Distinct apps logged today</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Most Used Today</span>
            <Award className="h-4 w-4 text-pink-600" />
          </div>
          <p className="mt-1.5 truncate text-lg font-black text-stone-950 sm:text-xl">
            {appSlices[0]?.name || '—'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-pink-700">
            {appSlices[0] ? `${formatMins(appSlices[0].mins)} (${appSlices[0].pct}% share)` : 'No data yet'}
          </p>
        </div>
      </div>

      {/* 2-Column Visual Stage: Live Status + Interactive Pie Chart */}
      <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT (5 cols): Live Status & Apps Opened Today Chips */}
        <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
                <Activity className="h-4 w-4 text-emerald-600" />
                Live Device Status
              </h2>
              {todayRow?.source === 'android_apk' ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                  Android APK • All Apps
                </span>
              ) : (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                  iOS / Web • SecureComm Only
                </span>
              )}
            </div>

            <div className="mt-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/60 p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-800">
                {isRecentlySynced ? 'Currently Open on Screen' : 'Last Detected Foreground App'}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xl font-black text-stone-950">
                  {liveOpenApp || 'No App Synced Today'}
                </span>
                {liveOpenApp && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black ${
                      isRecentlySynced
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isRecentlySynced ? 'bg-white animate-pulse' : 'bg-amber-700'}`} />
                    {isRecentlySynced ? 'LIVE NOW' : 'LAST OPEN'}
                  </span>
                )}
              </div>
              {liveAppSlice && (
                <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-white/80 p-2.5 text-center ring-1 ring-emerald-200/80">
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-stone-500">
                      Start Time
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-black text-emerald-900">
                      {liveAppSlice.openTime}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-stone-500">
                      End Time
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-black text-emerald-700">
                      {isRecentlySynced ? 'Running Live' : liveAppSlice.closeTime}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-stone-500">
                      Time Used
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-black text-stone-950">
                      {formatMins(liveAppSlice.mins)}
                    </p>
                  </div>
                </div>
              )}
              <p className="mt-2 text-[11px] text-stone-600">
                Device: <strong>{selectedUser?.display_name || '—'}</strong>
                {selectedUser?.last_seen_at && (
                  <>
                    {' '}• Last Seen:{' '}
                    <strong>
                      {new Date(selectedUser.last_seen_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </strong>
                  </>
                )}
              </p>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-[11px] font-black uppercase tracking-wider text-stone-500">
                All Apps Opened Today ({appSlices.length})
              </p>
              {appSlices.length === 0 ? (
                <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                  No apps logged yet for today. Ensure Android APK v1.5.4 is installed and Usage Access is enabled.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {appSlices.map((slice) => (
                    <button
                      key={slice.name}
                      type="button"
                      onMouseEnter={() => setHoveredApp(slice.name)}
                      onMouseLeave={() => setHoveredApp(null)}
                      onClick={() => setHoveredApp((prev) => (prev === slice.name ? null : slice.name))}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                        hoveredApp === slice.name
                          ? 'border-stone-900 bg-stone-950 text-white shadow'
                          : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span>{slice.name}</span>
                      <span className="font-mono text-[11px] opacity-80">{formatMins(slice.mins)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {todayRow?.source !== 'android_apk' && (
            <p className="mt-4 rounded-xl bg-amber-50 p-2.5 text-[10px] leading-relaxed text-amber-900">
              <strong>Note:</strong> iPhone / Web browsers block tracking other apps like Instagram or Meesho due to Apple iOS privacy rules. Android APK tracks all installed apps.
            </p>
          )}
        </div>

        {/* RIGHT (7 cols): Interactive Pie / Donut Chart with Full Description */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
                <PieChartIcon className="h-4 w-4 text-violet-600" />
                Today&apos;s App Usage Pie Chart
              </h2>
              <p className="text-[11px] text-stone-500">
                Hover or tap any slice or app label to inspect exact time &amp; percentage share
              </p>
            </div>
            <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-black text-violet-900">
              {formatMins(totalTodayMins)} Total
            </span>
          </div>

          {appSlices.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 text-xs text-stone-400">
              No app usage chart data for today yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
              {/* SVG Interactive Donut / Pie */}
              <div className="relative mx-auto flex h-52 w-52 items-center justify-center">
                <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
                  <circle
                    cx="90"
                    cy="90"
                    r="64"
                    fill="none"
                    stroke="#F5F5F4"
                    strokeWidth="26"
                  />
                  {donutSegments.map((seg) => {
                    const isActive = hoveredApp === seg.name;
                    return (
                      <circle
                        key={seg.name}
                        cx="90"
                        cy="90"
                        r="64"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isActive ? 31 : 26}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        className="cursor-pointer transition-all duration-200"
                        onMouseEnter={() => setHoveredApp(seg.name)}
                        onMouseLeave={() => setHoveredApp(null)}
                        onClick={() => setHoveredApp((prev) => (prev === seg.name ? null : seg.name))}
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  <span className="max-w-[100px] truncate text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    {activeHoverSlice ? activeHoverSlice.name : 'Today Total'}
                  </span>
                  <span className="mt-0.5 text-xl font-black text-stone-950">
                    {formatMins(activeHoverSlice ? activeHoverSlice.mins : totalTodayMins)}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700">
                    {activeHoverSlice ? `${activeHoverSlice.pct}% of today` : `${appSlices.length} app(s)`}
                  </span>
                </div>
              </div>

              {/* Pie Chart Legend & Exact Breakdown */}
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {appSlices.map((slice) => {
                  const isActive = hoveredApp === slice.name;
                  return (
                    <div
                      key={slice.name}
                      onMouseEnter={() => setHoveredApp(slice.name)}
                      onMouseLeave={() => setHoveredApp(null)}
                      onClick={() => setHoveredApp((prev) => (prev === slice.name ? null : slice.name))}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                        isActive
                          ? 'border-stone-900 bg-stone-950 text-white'
                          : 'border-stone-100 bg-stone-50/80 text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="truncate font-bold">{slice.name}</span>
                      </div>
                      <span className="shrink-0 font-mono font-black">
                        {formatMins(slice.mins)}{' '}
                        <span className="text-[10px] opacity-70">({slice.pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Section: Today's Complete App Usage Table */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-stone-100 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-black text-stone-950">
              Today&apos;s App Usage Table — {selectedUser?.display_name || 'Device'}
            </h2>
            <p className="text-[11px] text-stone-500">
              Complete list of every app opened today ({todayIso || 'Today'}) ranked by screen time
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search app name..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-3 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                <th className="w-12 px-4 py-3 text-center">#</th>
                <th className="px-3 py-3">App Name</th>
                <th className="px-3 py-3">Start Time</th>
                <th className="px-3 py-3">End Time</th>
                <th className="px-3 py-3">Total Time Used</th>
                <th className="w-44 px-3 py-3">Usage Share</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredTableApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-500">
                    No apps found for today.
                  </td>
                </tr>
              ) : (
                filteredTableApps.map((app, idx) => {
                  const isLiveApp = liveOpenApp === app.name;
                  return (
                    <tr
                      key={app.name}
                      className={
                        isLiveApp && isRecentlySynced
                          ? 'bg-emerald-50/70 hover:bg-emerald-50'
                          : 'hover:bg-emerald-50/40'
                      }
                    >
                      <td className="px-4 py-3 text-center font-mono font-bold text-stone-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: app.color }}
                          />
                          <span className="font-black text-stone-950">{app.name}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-emerald-800">
                        {app.openTime}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-stone-700">
                        {isLiveApp && isRecentlySynced ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
                            Running Live
                          </span>
                        ) : (
                          app.closeTime
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-black text-stone-950">
                        {formatMins(app.mins)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${app.pct}%`, backgroundColor: app.color }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono text-[11px] font-bold text-stone-600">
                            {app.pct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isLiveApp && isRecentlySynced ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                            LIVE OPEN
                          </span>
                        ) : isLiveApp ? (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                            Last Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-bold text-stone-600">
                            Opened Today
                          </span>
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
    </div>
  );
}
