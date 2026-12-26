'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  ChevronRight,
  Clock,
  Filter,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  X
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';
import { formatMinuteOfDay, parseAppBreakdown } from '@/lib/messenger/activityHelpers';

type ReportRange = 'today' | 'yesterday' | 'weekly' | 'monthly' | 'total';

interface ReportUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: string;
  installed_version?: string;
  activity_tracking_enabled: boolean;
  is_active: boolean;
  last_seen_at?: string | null;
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
  '#EC4899',
  '#EF4444',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#F59E0B',
  '#06B6D4',
  '#F97316',
  '#14B8A6'
];

function getAppHexColor(name: string, idx: number): string {
  const n = name.toLowerCase();
  if (n.includes('instagram')) return '#EC4899';
  if (n.includes('youtube')) return '#EF4444';
  if (n.includes('whatsapp')) return '#10B981';
  if (n.includes('facebook')) return '#2563EB';
  if (n.includes('meesho')) return '#9333EA';
  if (n.includes('snapchat')) return '#F59E0B';
  if (n.includes('chrome') || n.includes('browser')) return '#0EA5E9';
  if (n.includes('securecomm') || n.includes('mychatg')) return '#059669';
  return SLICE_PALETTE[idx % SLICE_PALETTE.length];
}

function formatMins(mins: number): string {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function AdminSocialActivityReportPage() {
  const [range, setRange] = useState<ReportRange>('weekly');
  const [customDate, setCustomDate] = useState('');
  const [dateWindow, setDateWindow] = useState<{ since: string; until: string }>({ since: '', until: '' });
  const [users, setUsers] = useState<ReportUser[]>([]);
  const [activities, setActivities] = useState<DailyActivityRow[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [selectedDayModal, setSelectedDayModal] = useState<{
    row: DailyActivityRow;
    userName: string;
    loginId: string;
    apps: { name: string; mins: number; pct: number; color: string; openTime: string; closeTime: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async (targetRange: ReportRange, targetDate = '') => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ mode: 'report', range: targetRange });
      if (targetDate) params.set('date', targetDate);
      const res = await fetch(`/api/messenger/telemetry?${params.toString()}`, {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      setUsers(data.users || []);
      setActivities(data.activities || []);
      setDateWindow({ since: data.sinceDate || '', until: data.untilDate || '' });
      setStorageWarning(data.storageHealth?.warning || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(range, customDate);
  }, [range, customDate, loadReport]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadReport(range, customDate);
      }
    }, 30000);
    return () => clearInterval(t);
  }, [range, customDate, loadReport]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities
      .filter((row) => {
        if (selectedUserId !== 'all' && row.user_id !== selectedUserId) return false;
        if (!q) return true;
        const u = userMap.get(row.user_id);
        const userMatch =
          (u?.display_name || '').toLowerCase().includes(q) ||
          (u?.login_id || '').toLowerCase().includes(q);
        const dateMatch = row.activity_date.toLowerCase().includes(q);
        const apps = Object.keys(parseAppBreakdown(row.app_breakdown).apps);
        const appMatch = apps.some((a) => a.toLowerCase().includes(q));
        return userMatch || dateMatch || appMatch;
      })
      .sort((a, b) => b.activity_date.localeCompare(a.activity_date));
  }, [activities, selectedUserId, searchQuery, userMap]);

  // Daily Bar Graph Series (Always populates all 7 rolling days up to Today IST for Weekly!)
  const dailySeries = useMemo(() => {
    const byDate = new Map<string, { date: string; totalMins: number; apps: Record<string, number> }>();
    for (const row of filteredRows) {
      const existing = byDate.get(row.activity_date) || {
        date: row.activity_date,
        totalMins: 0,
        apps: {}
      };
      existing.totalMins += row.total_screen_minutes || 0;
      const parsed = parseAppBreakdown(row.app_breakdown).apps;
      for (const [app, mins] of Object.entries(parsed)) {
        existing.apps[app] = (existing.apps[app] || 0) + mins;
      }
      byDate.set(row.activity_date, existing);
    }

    // Ensure rolling 7 calendar days ending Today IST always render on the X-axis when Weekly is selected
    if (!customDate && range === 'weekly') {
      const endIso = dateWindow.until || new Date(Date.now() + 19800_000).toISOString().slice(0, 10);
      const endMs = Date.parse(`${endIso}T00:00:00.000Z`);
      if (!Number.isNaN(endMs)) {
        for (let i = 6; i >= 0; i--) {
          const dStr = new Date(endMs - i * 86400_000).toISOString().slice(0, 10);
          if (!byDate.has(dStr)) {
            byDate.set(dStr, { date: dStr, totalMins: 0, apps: {} });
          }
        }
      }
    }

    const maxBars = range === 'weekly' && !customDate ? 7 : range === 'monthly' && !customDate ? 30 : 30;
    return Array.from(byDate.values())
      .map((d) => {
        const top = Object.entries(d.apps).sort((a, b) => b[1] - a[1])[0];
        return {
          ...d,
          topApp: top ? `${top[0]} (${formatMins(top[1])})` : 'No device sync'
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-maxBars);
  }, [filteredRows, range, customDate, dateWindow.until]);

  // Header KPIs
  const kpis = useMemo(() => {
    const totalMins = filteredRows.reduce((acc, r) => acc + (r.total_screen_minutes || 0), 0);
    const activeDaysCount = dailySeries.filter((d) => d.totalMins > 0).length;
    const avgDailyMins =
      activeDaysCount > 0 ? Math.round(totalMins / activeDaysCount) : 0;
    const peakDay =
      dailySeries.length > 0
        ? dailySeries.reduce((best, cur) => (cur.totalMins > best.totalMins ? cur : best), dailySeries[0])
        : null;

    const appTotals: Record<string, number> = {};
    for (const row of filteredRows) {
      for (const [app, mins] of Object.entries(parseAppBreakdown(row.app_breakdown).apps)) {
        appTotals[app] = (appTotals[app] || 0) + mins;
      }
    }
    const topAppEntry = Object.entries(appTotals).sort((a, b) => b[1] - a[1])[0] || null;
    return { totalMins, avgDailyMins, peakDay, topAppEntry };
  }, [filteredRows, dailySeries]);

  const maxDayMins = Math.max(1, ...dailySeries.map((d) => d.totalMins));

  const openDayDetails = (row: DailyActivityRow) => {
    const u = userMap.get(row.user_id);
    const parsed = parseAppBreakdown(row.app_breakdown);
    const entries = Object.entries(parsed.apps).sort((a, b) => b[1] - a[1]);
    const sum = entries.reduce((acc, [, m]) => acc + m, 0);
    const total = Math.max(1, row.total_screen_minutes || sum);
    const apps = entries.map(([name, mins], idx) => ({
      name,
      mins,
      pct: Math.max(1, Math.round((mins / total) * 100)),
      color: getAppHexColor(name, idx),
      openTime: formatMinuteOfDay(parsed.timings[name]?.openMin),
      closeTime: formatMinuteOfDay(parsed.timings[name]?.closeMin)
    }));
    setSelectedDayModal({
      row,
      userName: u?.display_name || row.user_id,
      loginId: u?.login_id || '',
      apps
    });
  };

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

      {/* Header Control Card: Search, User Filter, Weekly / Monthly / All Time */}
      <div className="mb-5 space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:mb-6 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-black text-stone-950 sm:text-xl">
              <BarChart3 className="h-5 w-5 text-violet-600" />
              Social Activity Report (Date-Wise History)
            </h1>
            <p className="mt-0.5 text-xs text-stone-500">
              Weekly &amp; monthly time spent trends + date-wise table. Click any date row to view full app breakdown.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/messenger/live-apps"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-emerald-700"
            >
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              Live Apps (Today) →
            </Link>
            <button
              type="button"
              onClick={() => loadReport(range, customDate)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-950 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Search + User Filter + Today/Yesterday/Weekly/Monthly/All Tabs + Custom Date Picker */}
        <div className="grid grid-cols-1 gap-3 border-t border-stone-100 pt-3.5 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user name, date, or app..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pl-9 pr-3 text-xs text-stone-900 outline-none focus:border-violet-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 lg:col-span-3">
            <Filter className="h-3.5 w-3.5 shrink-0 text-stone-500" />
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full bg-transparent text-xs font-bold text-stone-900 outline-none"
            >
              <option value="all">All Users</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} (@{u.login_id})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 lg:col-span-5 lg:justify-end">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'weekly', label: 'Weekly (7d)' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'total', label: 'All' }
              ] as { id: ReportRange; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCustomDate('');
                  setRange(opt.id);
                }}
                className={`rounded-xl px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                  !customDate && range === opt.id
                    ? 'bg-violet-700 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-700 hover:bg-violet-50'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2 py-1">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-violet-600" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                aria-label="Custom date filter"
                className="bg-transparent text-xs font-bold text-stone-900 outline-none"
              />
              {customDate && (
                <button
                  type="button"
                  onClick={() => setCustomDate('')}
                  title="Clear custom date"
                  className="rounded-md p-0.5 text-stone-500 hover:bg-stone-200 hover:text-stone-900 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Header KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Total Screen Time</span>
            <Clock className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">{formatMins(kpis.totalMins)}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">{filteredRows.length} date log(s)</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Daily Average</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">{formatMins(kpis.avgDailyMins)}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">Across {dailySeries.length} active day(s)</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Highest Usage Day</span>
            <Calendar className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-xl font-black text-stone-950">
            {kpis.peakDay ? formatMins(kpis.peakDay.totalMins) : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-stone-500">
            {kpis.peakDay ? kpis.peakDay.date : 'No peak day yet'}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-stone-500">
            <span>Top App Overall</span>
            <Award className="h-4 w-4 text-pink-600" />
          </div>
          <p className="mt-1.5 truncate text-xl font-black text-stone-950">
            {kpis.topAppEntry ? kpis.topAppEntry[0] : '—'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-pink-700">
            {kpis.topAppEntry ? `${formatMins(kpis.topAppEntry[1])} total` : 'No data yet'}
          </p>
        </div>
      </div>

      {/* Daily / Weekly / Monthly Bar Graph View */}
      <div className="mb-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              <Activity className="h-4 w-4 text-violet-600" />
              Day-by-Day Screen Time Graph (
              {customDate
                ? `Custom Date: ${customDate}`
                : range === 'today'
                ? `Today (${dateWindow.until || 'Today'})`
                : range === 'yesterday'
                ? `Yesterday (${dateWindow.until || 'Yesterday'})`
                : range === 'weekly'
                ? `Weekly (${dateWindow.since || 'Last 7d'} → ${dateWindow.until || 'Today'})`
                : range === 'monthly'
                ? `Monthly (${dateWindow.since || 'Last 30d'} → ${dateWindow.until || 'Today'})`
                : 'All Time'}
              )
            </h2>
            <p className="text-[11px] text-stone-500">
              Hover any day bar to see total screen time and top app used on that day
            </p>
          </div>
          <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-black text-violet-900">
            {dailySeries.length} day(s)
          </span>
        </div>

        {dailySeries.length === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 text-xs text-stone-400">
            No graph data recorded for this period yet.
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="flex h-52 min-w-[360px] items-end gap-2 rounded-xl border border-stone-100 bg-stone-50/70 px-4 pb-3 pt-9">
              {dailySeries.map((day) => {
                const heightPct = Math.max(8, Math.round((day.totalMins / maxDayMins) * 100));
                const isHovered = hoveredDay === day.date;
                return (
                  <div
                    key={day.date}
                    onMouseEnter={() => setHoveredDay(day.date)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onClick={() => setHoveredDay(isHovered ? null : day.date)}
                    className="relative flex h-full flex-1 flex-col items-center justify-end gap-1.5 cursor-pointer"
                  >
                    {isHovered && (
                      <div className="absolute -top-8 z-20 whitespace-nowrap rounded-lg bg-stone-950 px-2.5 py-1 text-[10px] font-bold text-amber-300 shadow-lg">
                        {day.date}: {formatMins(day.totalMins)} • {day.topApp}
                      </div>
                    )}
                    <span className="text-[9px] font-mono font-bold text-stone-600">
                      {formatMins(day.totalMins)}
                    </span>
                    <div
                      style={{ height: day.totalMins > 0 ? `${heightPct}%` : '6%' }}
                      className={`w-full max-w-[40px] rounded-t-xl transition-all ${
                        day.totalMins === 0
                          ? 'bg-stone-200 border border-dashed border-stone-300'
                          : isHovered
                          ? 'bg-gradient-to-t from-violet-700 via-violet-500 to-amber-400 ring-2 ring-amber-400'
                          : 'bg-gradient-to-t from-[#075E54] via-emerald-500 to-teal-400'
                      }`}
                    />
                    <span className="truncate font-mono text-[9px] font-bold text-stone-500">
                      {day.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Date-Wise Table View (Click Any Row for Full Day Details Modal) */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-sm font-black text-stone-950">Date-Wise Activity Table</h2>
            <p className="text-[11px] text-stone-500">
              Click any row to open that day&apos;s complete app breakdown &amp; chart
            </p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold text-stone-700">
            {filteredRows.length} record(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-3 py-3">User / Device</th>
                <th className="px-3 py-3">Total Screen Time</th>
                <th className="px-3 py-3">Apps Opened</th>
                <th className="px-3 py-3">Top App</th>
                <th className="px-3 py-3">Source</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading && filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-stone-400">
                    Loading Social Activity Report...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center">
                    <p className="text-xs font-bold text-stone-700">
                      No social activity records uploaded for this date filter yet.
                    </p>
                    <p className="mt-1 text-[11px] text-stone-500">
                      Ensure the phone has updated to <strong>APK v1.7.2</strong> and opened MyChatG once so background sync starts.
                    </p>
                    {users.filter((u) => u.is_active && u.activity_tracking_enabled).length > 0 && (
                      <div className="mx-auto mt-3 flex max-w-2xl flex-wrap items-center justify-center gap-2">
                        {users
                          .filter((u) => u.is_active && u.activity_tracking_enabled)
                          .map((u) => (
                            <span
                              key={u.id}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-[11px] text-stone-700"
                            >
                              <strong className="text-stone-950">{u.display_name}</strong>
                              <span className="text-stone-400">•</span>
                              <span>
                                {u.installed_version ? `v${u.installed_version}` : 'Old/Web'}
                              </span>
                              <span className="text-stone-400">•</span>
                              <span className="font-mono text-[10px] text-amber-800">
                                Last seen:{' '}
                                {u.last_seen_at
                                  ? new Date(u.last_seen_at).toLocaleString([], {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'Never'}
                              </span>
                            </span>
                          ))}
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const u = userMap.get(row.user_id);
                  const appsList = Object.entries(parseAppBreakdown(row.app_breakdown).apps).sort(
                    (a, b) => b[1] - a[1]
                  );
                  const topApp = appsList[0] || null;
                  const isAndroid = row.source === 'android_apk';

                  return (
                    <tr
                      key={row.id}
                      onClick={() => openDayDetails(row)}
                      className="cursor-pointer transition hover:bg-violet-50/50"
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono font-black text-stone-900">
                        {row.activity_date}
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="font-bold text-stone-950">{u?.display_name || row.user_id}</p>
                        {u?.login_id && <p className="text-[10px] text-stone-500">@{u.login_id}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5">
                        <span className="rounded-full bg-violet-100 px-2.5 py-1 font-mono text-[11px] font-black text-violet-900">
                          {formatMins(row.total_screen_minutes)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 font-bold text-stone-700">
                        {appsList.length} app(s)
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5">
                        {topApp ? (
                          <span className="font-bold text-stone-900">
                            {topApp[0]}{' '}
                            <span className="font-mono text-stone-500">({formatMins(topApp[1])})</span>
                          </span>
                        ) : (
                          <span className="text-stone-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5">
                        {isAndroid ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                            Android APK
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                            iOS / Web
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-xl bg-stone-950 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-stone-800 cursor-pointer"
                        >
                          View Day
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Click-on-Row: Full Day Details Modal */}
      {selectedDayModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 p-4 backdrop-blur-xs"
          onClick={() => setSelectedDayModal(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-stone-950 via-violet-950 to-[#075E54] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Day Activity Details • {selectedDayModal.row.activity_date}
                </p>
                <h3 className="mt-0.5 text-base font-black">{selectedDayModal.userName}</h3>
                <p className="text-[11px] text-emerald-200">
                  Total Screen Time: {formatMins(selectedDayModal.row.total_screen_minutes)} •{' '}
                  {selectedDayModal.apps.length} app(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayModal(null)}
                className="rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              {selectedDayModal.apps.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500">
                  No per-app breakdown recorded for this date.
                </p>
              ) : (
                <div className="max-h-80 overflow-auto rounded-xl border border-stone-200">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                        <th className="px-3.5 py-2.5">App Name</th>
                        <th className="px-3 py-2.5">Open Time</th>
                        <th className="px-3 py-2.5">Close Time</th>
                        <th className="px-3.5 py-2.5 text-right">Total Used</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {selectedDayModal.apps.map((app) => (
                        <tr key={app.name} className="hover:bg-violet-50/40">
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: app.color }}
                              />
                              <span className="font-bold text-stone-900">{app.name}</span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-emerald-800">
                            {app.openTime}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-stone-700">
                            {app.closeTime}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono font-black text-stone-950">
                            {formatMins(app.mins)}{' '}
                            <span className="font-normal text-stone-400">({app.pct}%)</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedDayModal(null)}
                  className="rounded-xl bg-stone-950 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
