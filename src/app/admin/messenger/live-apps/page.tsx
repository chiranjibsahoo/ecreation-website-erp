'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  BarChart3,
  ChevronLeft,
  ChevronRight,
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
  installed_version?: string;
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
  '#10B981', // emerald - WhatsApp / MyChatG
  '#3B82F6', // blue - Facebook
  '#8B5CF6', // violet - Meesho / Games
  '#F59E0B', // amber - Snapchat
  '#06B6D4', // cyan - Telegram / Chrome
  '#F97316', // orange - Ixigo / Swiggy
  '#14B8A6', // teal
  '#6366F1', // indigo
  '#84CC16', // lime
  '#D946EF', // fuchsia
  '#0284C7', // sky-600
  '#E11D48', // rose-600
  '#0D9488', // teal-600
  '#7C3AED', // violet-600
  '#CA8A04', // yellow-600
  '#EA580C', // orange-600
  '#2563EB', // blue-600
  '#16A34A', // green-600
  '#9333EA', // purple-600
  '#DB2777', // pink-600
  '#0891B2', // cyan-600
  '#4F46E5'  // indigo-600
];

const TABLE_PAGE_SIZE = 10;

function getAppHexColor(name: string, fallbackIdx: number): string {
  const n = name.toLowerCase();
  if (n.includes('instagram')) return '#EC4899';
  if (n.includes('youtube')) return '#EF4444';
  if (n.includes('whatsapp')) return '#10B981';
  if (n.includes('facebook')) return '#2563EB';
  if (n.includes('meesho')) return '#9333EA';
  if (n.includes('snapchat')) return '#F59E0B';
  if (n.includes('chrome') || n.includes('browser')) return '#0EA5E9';
  if (n.includes('securecomm') || n.includes('mychatg')) return '#059669';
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
  const [tablePage, setTablePage] = useState(1);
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
    }, 8000);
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
      rank: idx + 1,
      name,
      mins,
      pct: Math.max(1, Math.round((mins / total) * 100)),
      color: getAppHexColor(name, idx),
      openMin: parsedToday.timings[name]?.openMin ?? null,
      closeMin: parsedToday.timings[name]?.closeMin ?? null,
      openTime: formatMinuteOfDay(parsedToday.timings[name]?.openMin),
      closeTime: formatMinuteOfDay(parsedToday.timings[name]?.closeMin)
    }));
  }, [parsedToday.apps, parsedToday.timings, todayRow]);

  const totalTodayMins = useMemo(() => {
    const sumApps = appSlices.reduce((acc, s) => acc + s.mins, 0);
    return Math.max(todayRow?.total_screen_minutes || 0, sumApps);
  }, [todayRow, appSlices]);

  // Determine Currently Open Live App (strict: if APK explicitly reports 0 apps open on Home/Locked screen, do NOT fake top app as live!)
  const liveOpenApp = useMemo(() => {
    if (parsedToday.currentApp) return parsedToday.currentApp;
    if (parsedToday.liveExplicitlyTracked) return null;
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
    return Date.now() - Date.parse(todayRow.updated_at) <= 3 * 60_000;
  }, [todayRow]);

  // Strictly ONLY currently-open apps (when closed from screen or phone locked, drops LIVE GREEN immediately!)
  const activeLiveApps = useMemo(() => {
    if (parsedToday.liveApps.length > 0) {
      return parsedToday.liveApps.map((la) => ({
        ...la,
        startTime: formatMinuteOfDay(la.sinceMin ?? parsedToday.timings[la.name]?.openMin),
        endTime:
          isRecentlySynced && la.isForeground
            ? 'Running Live'
            : formatMinuteOfDay(la.endMin ?? parsedToday.timings[la.name]?.closeMin),
        todayMins: parsedToday.apps[la.name] || Math.max(1, la.elapsedMins)
      }));
    }
    if (parsedToday.liveExplicitlyTracked) {
      return [];
    }
    if (liveOpenApp) {
      const t = parsedToday.timings[liveOpenApp];
      return [
        {
          name: liveOpenApp,
          sinceMin: parsedToday.currentAppSinceMin ?? t?.openMin ?? null,
          endMin: t?.closeMin ?? null,
          elapsedMins: parsedToday.currentAppElapsedMins || 1,
          isForeground: true,
          seenEpochMin: 0,
          startTime: formatMinuteOfDay(parsedToday.currentAppSinceMin ?? t?.openMin),
          endTime: isRecentlySynced ? 'Running Live' : formatMinuteOfDay(t?.closeMin),
          todayMins: parsedToday.apps[liveOpenApp] || 1
        }
      ];
    }
    return [];
  }, [parsedToday, liveOpenApp, isRecentlySynced]);

  const liveAppNamesSet = useMemo(
    () => new Set(activeLiveApps.map((a) => a.name)),
    [activeLiveApps]
  );

  const liveInfoByName = useMemo(
    () => new Map(activeLiveApps.map((a) => [a.name, a])),
    [activeLiveApps]
  );

  // All tracked devices live snapshot (so Admin sees Karan, Karamveer, Sooraj, Archana simultaneously!)
  const allDeviceSnapshots = useMemo(() => {
    const trackedUsers = users.filter((u) => u.is_active && u.activity_tracking_enabled);
    const list = trackedUsers.length > 0 ? trackedUsers : users.filter((u) => u.is_active);
    return list.map((u) => {
      const row = activities.find((a) => a.user_id === u.id) || null;
      const parsed = parseAppBreakdown(row?.app_breakdown);
      const entries = Object.entries(parsed.apps).sort((a, b) => b[1] - a[1]);
      const sumApps = entries.reduce((acc, [, m]) => acc + m, 0);
      const totalMins = Math.max(row?.total_screen_minutes || 0, sumApps);
      const liveApp = parsed.currentApp || (parsed.liveExplicitlyTracked ? null : entries[0]?.[0] || null);
      const liveAppsList =
        parsed.liveApps.length > 0
          ? parsed.liveApps.map((la) => ({
              name: la.name,
              elapsedMins: la.elapsedMins,
              isForeground: la.isForeground,
              startTime: formatMinuteOfDay(la.sinceMin ?? parsed.timings[la.name]?.openMin),
              endTime: formatMinuteOfDay(la.endMin ?? parsed.timings[la.name]?.closeMin)
            }))
          : parsed.liveExplicitlyTracked
          ? []
          : liveApp
          ? [
              {
                name: liveApp,
                elapsedMins: parsed.currentAppElapsedMins || 1,
                isForeground: true,
                startTime: formatMinuteOfDay(parsed.currentAppSinceMin ?? parsed.timings[liveApp]?.openMin),
                endTime: formatMinuteOfDay(parsed.timings[liveApp]?.closeMin)
              }
            ]
          : [];
      const liveTiming = liveApp ? parsed.timings[liveApp] : null;
      const syncAgeMs = row?.updated_at ? Date.now() - Date.parse(row.updated_at) : Infinity;
      const isLive = syncAgeMs <= 3 * 60_000 && liveAppsList.length > 0;
      const appCount = entries.length;
      return {
        user: u,
        row,
        liveApp,
        liveAppsList,
        liveMins: liveApp ? parsed.apps[liveApp] || 0 : 0,
        liveSinceTime: formatMinuteOfDay(parsed.currentAppSinceMin),
        liveElapsedMins: parsed.currentAppElapsedMins || 0,
        recentAppsCount: Math.max(liveAppsList.length, parsed.recentAppsCount || 0),
        startTime: formatMinuteOfDay(liveTiming?.openMin),
        totalMins,
        appCount,
        isLive,
        installedVersion: u.installed_version || '',
        usageAccessMissing: Boolean(parsed.usageAccessMissing),
        source: row?.source || ''
      };
    });
  }, [users, activities]);

  const filteredTableApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q ? appSlices.filter((s) => s.name.toLowerCase().includes(q)) : appSlices;
    // Pin ALL currently LIVE OPEN apps to the top rows so Admin sees MyChatG + YouTube + Instagram immediately!
    if (isRecentlySynced && liveAppNamesSet.size > 0) {
      const liveRows: typeof base = [];
      const otherRows: typeof base = [];
      for (const row of base) {
        if (liveAppNamesSet.has(row.name)) liveRows.push(row);
        else otherRows.push(row);
      }
      liveRows.sort((a, b) => {
        const ia = activeLiveApps.findIndex((x) => x.name === a.name);
        const ib = activeLiveApps.findIndex((x) => x.name === b.name);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
      return [...liveRows, ...otherRows];
    }
    return base;
  }, [appSlices, searchQuery, isRecentlySynced, liveAppNamesSet, activeLiveApps]);

  useEffect(() => {
    setTablePage(1);
  }, [selectedUserId, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTableApps.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(tablePage, totalPages);
  const paginatedTableApps = useMemo(() => {
    const startIdx = (safePage - 1) * TABLE_PAGE_SIZE;
    return filteredTableApps.slice(startIdx, startIdx + TABLE_PAGE_SIZE);
  }, [filteredTableApps, safePage]);

  const grandTotalSummary = useMemo(() => {
    const totalMins = filteredTableApps.reduce((acc, s) => acc + s.mins, 0);
    let earliestOpen: number | null = null;
    let latestClose: number | null = null;
    for (const s of filteredTableApps) {
      if (s.openMin !== null && (earliestOpen === null || s.openMin < earliestOpen)) {
        earliestOpen = s.openMin;
      }
      if (s.closeMin !== null && (latestClose === null || s.closeMin > latestClose)) {
        latestClose = s.closeMin;
      }
    }
    return {
      count: filteredTableApps.length,
      totalMins,
      earliestStart: formatMinuteOfDay(earliestOpen),
      latestEnd: formatMinuteOfDay(latestClose)
    };
  }, [filteredTableApps]);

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
      <MessengerSubNav version="1.7.9" />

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
              {liveAutoRefresh ? 'Live 8s' : 'Paused'}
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

      {/* ALL DEVICES LIVE MONITOR STRIP (See Karamveer, Karan, Sooraj, Archana side-by-side right now!) */}
      {allDeviceSnapshots.length > 0 && (
        <div className="mb-5 sm:mb-6">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-wider text-stone-600">
              All Devices — Live Open App Right Now ({allDeviceSnapshots.length})
            </p>
            <span className="text-[11px] text-stone-500">Tap any phone to inspect full chart &amp; table</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {allDeviceSnapshots.map((snap) => {
              const isSelected = snap.user.id === selectedUserId;
              return (
                <button
                  key={snap.user.id}
                  type="button"
                  onClick={() => setSelectedUserId(snap.user.id)}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/90 ring-2 ring-emerald-500/40 shadow-sm'
                      : 'border-stone-200 bg-white hover:border-emerald-300 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-black text-stone-950">
                      {snap.user.display_name}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-black ${
                        snap.isLive
                          ? 'bg-emerald-600 text-white'
                          : snap.liveApp
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-stone-100 text-stone-500'
                      }`}
                    >
                      {snap.isLive && <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />}
                      {snap.isLive
                        ? snap.liveAppsList.length > 1
                          ? `${snap.liveAppsList.length} LIVE APPS`
                          : 'LIVE'
                        : snap.row
                        ? 'IDLE / CLOSED'
                        : 'NO SYNC'}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-black text-emerald-950">
                      {snap.liveApp || (snap.row ? 'Screen Idle / Closed' : 'No Apps Synced')}
                    </span>
                    {snap.totalMins > 0 && (
                      <span className="shrink-0 font-mono text-xs font-black text-red-600">
                        {formatMins(snap.totalMins)}
                      </span>
                    )}
                  </div>

                  {snap.liveAppsList.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {snap.liveAppsList.slice(0, 4).map((la) => (
                        <span
                          key={la.name}
                          title={`${la.name} • Live ${la.elapsedMins}m • Start: ${la.startTime} • End: ${la.isForeground && snap.isLive ? 'Running Live' : la.endTime}`}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-black ${
                            snap.isLive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${snap.isLive ? 'bg-white animate-pulse' : 'bg-amber-700'}`} />
                          {la.name} ({la.elapsedMins}m)
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-1.5 flex items-center justify-between text-[10px]">
                    {snap.usageAccessMissing ? (
                      <span className="font-bold text-rose-600">
                        Usage Access OFF on phone!
                      </span>
                    ) : snap.installedVersion && snap.installedVersion !== '1.7.9' ? (
                      <span className="font-bold text-amber-700">
                        v{snap.installedVersion} → Update APK to v1.7.9
                      </span>
                    ) : snap.source === 'android_apk' ? (
                      <span className="font-semibold text-stone-600">
                        {snap.liveAppsList.length} open now • {snap.appCount} today
                      </span>
                    ) : snap.source === 'web_pwa' ? (
                      <span className="font-semibold text-amber-700">
                        Browser/iOS (MyChatG only)
                      </span>
                    ) : (
                      <span className="text-stone-400">Waiting for v1.7.9 sync</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {parsedToday.usageAccessMissing && (
        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-black">
              Usage Access Permission is OFF on {selectedUser?.display_name || 'this phone'}!
            </p>
            <p className="mt-0.5 text-rose-900">
              Isliye Android Instagram, Snapchat, YouTube jaise dusre apps report nahi kar paa raha hai. Phone me MyChatG khol kar yellow <strong>&ldquo;Enable Now →&rdquo;</strong> button (Usage Access) ON kar dein — 15 second me saare apps live aane lagenge!
            </p>
          </div>
        </div>
      )}

      {/* 4 Live KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-800">
            <span>
              {isRecentlySynced && activeLiveApps.length > 0
                ? `Live Open Apps (${activeLiveApps.length})`
                : 'Live Open Apps'}
            </span>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isRecentlySynced && activeLiveApps.length > 0 ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'
              }`}
            />
          </div>
          <p className="mt-1.5 truncate text-lg font-black text-emerald-950 sm:text-xl">
            {activeLiveApps.length > 1
              ? `${activeLiveApps.length} Apps Open Now`
              : activeLiveApps.length === 1
              ? activeLiveApps[0].name
              : todayRow
              ? '0 Open (Screen Idle)'
              : 'No Activity'}
          </p>
          <p className="mt-0.5 truncate text-[11px] font-semibold text-emerald-700">
            {activeLiveApps.length > 0
              ? activeLiveApps.map((a) => a.name).join(' • ')
              : todayRow?.updated_at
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
          <p className="mt-1.5 text-xl font-black text-red-600 sm:text-2xl">
            {formatMins(totalTodayMins)}
          </p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            {todayRow?.source === 'android_apk' ? 'Android APK (All Apps)' : todayRow ? 'iOS/Web (MyChatG)' : 'Today'}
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

        <div className="relative overflow-hidden rounded-2xl border border-pink-400/60 bg-gradient-to-br from-rose-600 via-pink-600 to-amber-500 p-4 text-white shadow-md ring-2 ring-pink-300/50">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-pink-100">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[9px] font-black text-white">
              #1 Most Used Today
            </span>
            <Award className="h-4 w-4 text-amber-200" />
          </div>
          <p className="mt-2 truncate text-xl font-black text-white drop-shadow-2xs sm:text-2xl">
            {appSlices[0]?.name || '—'}
          </p>
          <p className="mt-0.5 text-[11px] font-black text-white">
            {appSlices[0]
              ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-red-600 shadow-2xs">
                  {formatMins(appSlices[0].mins)} ({appSlices[0].pct}% of screen time)
                </span>
              )
              : 'No data yet'}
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
                  iOS / Web • MyChatG Only
                </span>
              )}
            </div>

            <div className="mt-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-800">
                  {isRecentlySynced
                    ? `Currently Open on Screen (${activeLiveApps.length})`
                    : `Last Detected Active Apps (${activeLiveApps.length})`}
                </p>
                {activeLiveApps.length > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      isRecentlySynced
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isRecentlySynced ? 'bg-white animate-pulse' : 'bg-amber-700'}`} />
                    {isRecentlySynced ? `${activeLiveApps.length} LIVE GREEN` : 'LAST OPEN'}
                  </span>
                )}
              </div>

              {activeLiveApps.length === 0 ? (
                <div className="mt-2 rounded-xl border border-stone-200 bg-white/80 p-3 text-xs text-stone-600">
                  <p className="font-black text-stone-900">0 Apps Currently Open on Screen</p>
                  <p className="mt-0.5 text-[11px] text-stone-500">
                    All apps are closed / screen is on Home or Locked. Closed apps automatically leave Live Green mode.
                  </p>
                </div>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {activeLiveApps.map((la) => {
                    const isFocused = hoveredApp === la.name || (!hoveredApp && la.isForeground);
                    return (
                      <div
                        key={la.name}
                        onMouseEnter={() => setHoveredApp(la.name)}
                        onMouseLeave={() => setHoveredApp(null)}
                        title={`${la.name} • Live ${la.elapsedMins}m • Start: ${la.startTime} • End: ${la.endTime}`}
                        className={`rounded-xl border p-2.5 transition cursor-pointer ${
                          isFocused
                            ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300'
                            : 'border-emerald-400 bg-emerald-100/90 text-emerald-950 hover:bg-emerald-200/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${isFocused ? 'bg-white animate-ping' : 'bg-emerald-600 animate-pulse'}`} />
                            <span className="truncate text-sm font-black">{la.name}</span>
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                isFocused
                                  ? 'bg-white/25 text-white'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              {la.isForeground ? 'ON SCREEN' : 'LIVE OPEN'}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-xs font-black ${
                              isFocused ? 'text-amber-200' : 'text-emerald-900'
                            }`}
                          >
                            {la.elapsedMins}m live
                          </span>
                        </div>
                        <div
                          className={`mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono ${
                            isFocused ? 'text-emerald-100' : 'text-emerald-800'
                          }`}
                        >
                          <span>Start: <strong>{la.startTime}</strong></span>
                          <span>End: <strong>{la.endTime}</strong></span>
                          <span>Today: <strong>{formatMins(la.todayMins)}</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600">
                <span>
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
                </span>
                {parsedToday.recentAppsCount > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900">
                    {activeLiveApps.length} live • {appSlices.length} today
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                  All Apps Opened Today ({appSlices.length})
                </p>
                <span className="text-[10px] font-semibold text-stone-400">Ranked by usage</span>
              </div>
              {appSlices.length === 0 ? (
                <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                  No apps logged yet for today. Ensure Android APK v1.6.4 is installed and Usage Access is enabled.
                </p>
              ) : (
                <div className="grid max-h-[340px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {appSlices.map((slice) => {
                    const liveEntry = liveInfoByName.get(slice.name);
                    const isLiveChip = Boolean(liveEntry) && isRecentlySynced;
                    const isHovered = hoveredApp === slice.name;
                    return (
                      <button
                        key={slice.name}
                        type="button"
                        onMouseEnter={() => setHoveredApp(slice.name)}
                        onMouseLeave={() => setHoveredApp(null)}
                        onClick={() => setHoveredApp((prev) => (prev === slice.name ? null : slice.name))}
                        title={`${slice.name} • Start: ${liveEntry?.startTime || slice.openTime} • End: ${isLiveChip && liveEntry ? liveEntry.endTime : slice.closeTime} • Live: ${liveEntry ? `${liveEntry.elapsedMins}m` : formatMins(slice.mins)}`}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                          isHovered
                            ? 'border-stone-900 bg-stone-950 text-white shadow'
                            : isLiveChip
                            ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300'
                            : 'border-stone-200 bg-stone-50/80 text-stone-800 hover:bg-stone-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-black ${
                              isHovered
                                ? 'bg-white/20 text-white'
                                : isLiveChip
                                ? 'bg-white/25 text-white'
                                : 'bg-stone-200/80 text-stone-600'
                            }`}
                          >
                            {slice.rank}
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="truncate font-bold">{slice.name}</span>
                          {isLiveChip && (
                            <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[8px] font-black uppercase text-emerald-700">
                              LIVE
                            </span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 font-mono text-[11px] font-black ${
                            isHovered ? 'text-red-300' : isLiveChip ? 'text-white' : 'text-red-600'
                          }`}
                        >
                          {formatMins(slice.mins)}
                        </span>
                      </button>
                    );
                  })}
                  {activeHoverSlice && (
                    <div className="mt-2.5 rounded-xl border border-stone-800 bg-stone-950 p-3 text-xs text-white shadow">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-amber-300">{activeHoverSlice.name}</span>
                        <span className="font-mono font-black text-emerald-300">
                          {liveInfoByName.get(activeHoverSlice.name)
                            ? `${liveInfoByName.get(activeHoverSlice.name)!.elapsedMins}m live`
                            : `${formatMins(activeHoverSlice.mins)} today`}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-stone-300">
                        <span>
                          Start:{' '}
                          <strong className="text-white">
                            {liveInfoByName.get(activeHoverSlice.name)?.startTime || activeHoverSlice.openTime}
                          </strong>
                        </span>
                        <span>
                          End:{' '}
                          <strong className="text-white">
                            {isRecentlySynced && liveInfoByName.get(activeHoverSlice.name)
                              ? liveInfoByName.get(activeHoverSlice.name)!.endTime
                              : activeHoverSlice.closeTime}
                          </strong>
                        </span>
                        <span>
                          Total Used:{' '}
                          <strong className="text-red-400">{formatMins(activeHoverSlice.mins)}</strong>
                        </span>
                      </div>
                    </div>
                  )}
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
            <span className="rounded-full bg-red-100 px-2.5 py-1 text-[10px] font-black text-red-700">
              {formatMins(totalTodayMins)} Total
            </span>
          </div>

          {appSlices.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 text-xs text-stone-400">
              No app usage chart data for today yet.
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Top: Centered Large Interactive Donut Chart */}
              <div className="flex flex-col items-center justify-center gap-4 sm:flex-row sm:justify-around">
                <div className="relative flex h-56 w-56 shrink-0 items-center justify-center">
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
                          strokeWidth={isActive ? 32 : 26}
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
                    <span className="max-w-[110px] truncate text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      {activeHoverSlice ? activeHoverSlice.name : 'Today Total'}
                    </span>
                    <span className="mt-0.5 text-xl font-black text-red-600">
                      {formatMins(activeHoverSlice ? activeHoverSlice.mins : totalTodayMins)}
                    </span>
                    <span className="text-[10px] font-black text-red-600">
                      {activeHoverSlice ? `${activeHoverSlice.pct}% of today` : `All ${appSlices.length} apps`}
                    </span>
                  </div>
                </div>

                {/* Quick Top-3 Summary Callout beside Donut */}
                <div className="w-full max-w-xs space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                    Top 3 Apps Breakdown
                  </p>
                  {appSlices.slice(0, 3).map((top) => (
                    <div
                      key={top.name}
                      onMouseEnter={() => setHoveredApp(top.name)}
                      onMouseLeave={() => setHoveredApp(null)}
                      className="rounded-xl border border-stone-100 bg-stone-50 px-3 py-2 cursor-pointer hover:border-stone-300"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-bold text-stone-900 truncate">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: top.color }}
                          />
                          #{top.rank} {top.name}
                        </span>
                        <span className="font-mono font-black text-red-600">
                          {formatMins(top.mins)} ({top.pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${top.pct}%`, backgroundColor: top.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom: Full All-Apps Legend Grid (Shows ALL 22+ Apps Clearly — Nothing Cut Off!) */}
              <div className="border-t border-stone-100 pt-3">
                <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-stone-400">
                  Complete Breakdown — All {appSlices.length} Apps Shown
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {appSlices.map((slice) => {
                    const isActive = hoveredApp === slice.name;
                    const liveEntry = liveInfoByName.get(slice.name);
                    const isLiveSlice = Boolean(liveEntry) && isRecentlySynced;
                    return (
                      <div
                        key={slice.name}
                        onMouseEnter={() => setHoveredApp(slice.name)}
                        onMouseLeave={() => setHoveredApp(null)}
                        onClick={() => setHoveredApp((prev) => (prev === slice.name ? null : slice.name))}
                        title={`${slice.name} • Start: ${liveEntry?.startTime || slice.openTime} • End: ${isLiveSlice && liveEntry ? liveEntry.endTime : slice.closeTime} • Live: ${liveEntry ? `${liveEntry.elapsedMins}m` : formatMins(slice.mins)}`}
                        className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                          isActive
                            ? 'border-stone-900 bg-stone-950 text-white'
                            : isLiveSlice
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                            : 'border-stone-100 bg-stone-50/80 text-stone-800 hover:bg-stone-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="truncate font-bold">
                            {slice.rank}. {slice.name}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 font-mono font-black ${
                            isActive ? 'text-red-300' : isLiveSlice ? 'text-white' : 'text-red-600'
                          }`}
                        >
                          {formatMins(slice.mins)}{' '}
                          <span className="text-[10px]">({slice.pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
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

        <div className="max-h-[540px] overflow-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-stone-200 bg-stone-100 text-[10px] font-black uppercase tracking-wider text-stone-600 shadow-2xs">
                <th className="w-14 px-4 py-3 text-center">#</th>
                <th className="px-3 py-3">App Name</th>
                <th className="px-3 py-3">Start Time</th>
                <th className="px-3 py-3">End Time</th>
                <th className="px-3 py-3">Total Time Used</th>
                <th className="w-44 px-3 py-3">Usage Share</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {paginatedTableApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-500">
                    No apps found for today.
                  </td>
                </tr>
              ) : (
                paginatedTableApps.map((app, idx) => {
                  const liveEntry = liveInfoByName.get(app.name);
                  const isLiveApp = Boolean(liveEntry);
                  const isCurrentlyBusy = isLiveApp && isRecentlySynced;
                  const serialNo = (safePage - 1) * TABLE_PAGE_SIZE + idx + 1;
                  const displayStart = liveEntry?.startTime && liveEntry.startTime !== '—' ? liveEntry.startTime : app.openTime;
                  const displayEnd = liveEntry?.endTime && liveEntry.endTime !== '—' ? liveEntry.endTime : app.closeTime;
                  return (
                    <tr
                      key={app.name}
                      onMouseEnter={() => setHoveredApp(app.name)}
                      onMouseLeave={() => setHoveredApp(null)}
                      title={`${app.name} • Live ${liveEntry ? `${liveEntry.elapsedMins}m` : formatMins(app.mins)} • Start: ${displayStart} • End: ${isCurrentlyBusy ? (liveEntry?.isForeground ? 'Running Live' : displayEnd) : app.closeTime}`}
                      className={
                        isCurrentlyBusy
                          ? 'border-l-4 border-l-emerald-600 bg-gradient-to-r from-emerald-100/90 via-emerald-50/80 to-teal-50/60 hover:from-emerald-100'
                          : 'hover:bg-stone-50'
                      }
                    >
                      <td className="px-4 py-3 text-center font-mono font-bold text-stone-500">
                        {isCurrentlyBusy ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-black text-white shadow-xs">
                            ★
                          </span>
                        ) : (
                          serialNo
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white shadow-2xs"
                            style={{ backgroundColor: app.color }}
                          />
                          <span
                            className={`font-black ${
                              isCurrentlyBusy ? 'text-emerald-950 text-[13px]' : 'text-stone-950'
                            }`}
                          >
                            {app.name}
                          </span>
                          {isCurrentlyBusy && (
                            <span className="rounded-md bg-emerald-600/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-800 ring-1 ring-emerald-500/40">
                              {liveEntry?.isForeground ? `Live Screen (${liveEntry.elapsedMins}m)` : `Open Live (${liveEntry?.elapsedMins || 1}m)`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-emerald-800">
                        {displayStart}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold text-stone-700">
                        {isCurrentlyBusy && liveEntry?.isForeground ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-2 py-0.5 font-black text-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-ping" />
                            Running Live
                          </span>
                        ) : (
                          displayEnd
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-black text-red-600">
                        {formatMins(app.mins)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-200/80">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${app.pct}%`, backgroundColor: app.color }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono text-[11px] font-black text-red-600">
                            {app.pct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isCurrentlyBusy ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-black text-white shadow-sm ring-2 ring-emerald-300">
                            <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                            LIVE • {liveEntry?.elapsedMins || 1}m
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

            {/* Frozen Sticky Grand Total Footer (Always Visible Across All Pages!) */}
            {filteredTableApps.length > 0 && (
              <tfoot className="sticky bottom-0 z-10">
                <tr className="border-t-2 border-stone-900 bg-stone-950 text-white shadow-[0_-4px_12px_rgba(0,0,0,0.12)]">
                  <td className="px-4 py-3 text-center font-mono text-[10px] font-black text-amber-300">
                    Σ
                  </td>
                  <td className="px-3 py-3">
                    <span className="text-xs font-black uppercase tracking-wider text-white">
                      Grand Total
                    </span>
                    <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      All {grandTotalSummary.count} Apps
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs font-bold text-emerald-300">
                    {grandTotalSummary.earliestStart}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs font-bold text-amber-200">
                    {isRecentlySynced ? 'Live Now' : grandTotalSummary.latestEnd}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-sm font-black text-red-400">
                    {formatMins(grandTotalSummary.totalMins)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
                        <div className="h-full w-full rounded-full bg-gradient-to-r from-red-500 to-rose-400" />
                      </div>
                      <span className="w-9 text-right font-mono text-[11px] font-black text-red-400">
                        100%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-[10px] font-bold text-stone-300">
                    Frozen Total
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Centered Pagination Bar (10 Apps Per Page) */}
        {filteredTableApps.length > TABLE_PAGE_SIZE && (
          <div className="flex flex-col items-center justify-center gap-2 border-t border-stone-200 bg-stone-50/80 px-4 py-3 sm:flex-row sm:gap-4">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setTablePage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-800 shadow-2xs transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>

            <div className="flex items-center gap-2 text-xs font-bold text-stone-700">
              <span>
                Page <strong className="text-stone-950">{safePage}</strong> of{' '}
                <strong className="text-stone-950">{totalPages}</strong>
              </span>
              <span className="text-stone-300">•</span>
              <span className="text-[11px] font-medium text-stone-500">
                Showing {(safePage - 1) * TABLE_PAGE_SIZE + 1}–
                {Math.min(safePage * TABLE_PAGE_SIZE, filteredTableApps.length)} of{' '}
                {filteredTableApps.length} apps
              </span>
            </div>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-800 shadow-2xs transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
