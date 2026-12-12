'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  Clock,
  Crown,
  Filter,
  Flame,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Table as TableIcon,
  TrendingUp,
  Users
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';
import { parseAppBreakdown } from '@/lib/messenger/activityHelpers';

type TimeRange = 'daily' | 'weekly' | 'monthly' | 'total';

interface ReportUser {
  id: string;
  display_name: string;
  login_id: string;
  mobile_number: string;
  device_type: string;
  activity_tracking_enabled: boolean;
  is_active: boolean;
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

const RANGE_OPTIONS: { id: TimeRange; label: string; sub: string }[] = [
  { id: 'daily', label: 'Daily', sub: 'Today' },
  { id: 'weekly', label: 'Weekly', sub: 'Last 7 Days' },
  { id: 'monthly', label: 'Monthly', sub: 'Last 30 Days' },
  { id: 'total', label: 'Total', sub: 'All-Time' }
];

const APP_COLORS: Record<string, { bar: string; badge: string; hex: string }> = {
  Instagram: { bar: 'from-pink-500 to-rose-500', badge: 'bg-pink-100 text-pink-800', hex: '#EC4899' },
  YouTube: { bar: 'from-red-500 to-red-600', badge: 'bg-red-100 text-red-800', hex: '#EF4444' },
  Facebook: { bar: 'from-blue-500 to-blue-600', badge: 'bg-blue-100 text-blue-800', hex: '#2563EB' },
  WhatsApp: { bar: 'from-emerald-500 to-green-600', badge: 'bg-emerald-100 text-emerald-800', hex: '#10B981' },
  Snapchat: { bar: 'from-amber-400 to-yellow-500', badge: 'bg-amber-100 text-amber-900', hex: '#F59E0B' },
  Chrome: { bar: 'from-sky-500 to-cyan-500', badge: 'bg-sky-100 text-sky-800', hex: '#0EA5E9' },
  Telegram: { bar: 'from-cyan-500 to-teal-500', badge: 'bg-cyan-100 text-cyan-800', hex: '#06B6D4' },
  Games: { bar: 'from-purple-500 to-indigo-600', badge: 'bg-purple-100 text-purple-800', hex: '#8B5CF6' }
};

function getAppColor(name: string) {
  for (const [key, val] of Object.entries(APP_COLORS)) {
    if (name.toLowerCase().includes(key.toLowerCase())) return val;
  }
  return { bar: 'from-stone-500 to-stone-700', badge: 'bg-stone-100 text-stone-700', hex: '#78716C' };
}

function formatMins(mins: number): string {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function getAppMinutes(breakdown: Record<string, number> | undefined, keyword: string): number {
  const apps = parseAppBreakdown(breakdown).apps;
  let sum = 0;
  const k = keyword.toLowerCase();
  for (const [app, mins] of Object.entries(apps)) {
    if (app.toLowerCase().includes(k)) sum += Number(mins) || 0;
  }
  return sum;
}

export default function AdminSocialActivityReportPage() {
  const [range, setRange] = useState<TimeRange>('daily');
  const [users, setUsers] = useState<ReportUser[]>([]);
  const [activities, setActivities] = useState<DailyActivityRow[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async (targetRange: TimeRange) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/messenger/telemetry?mode=report&range=${encodeURIComponent(targetRange)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      setUsers(data.users || []);
      setActivities(data.activities || []);
      setStorageWarning(data.storageHealth?.warning || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(range);
  }, [range, loadReport]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  // Apply User Filter + Search Query
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities.filter((row) => {
      if (selectedUserId !== 'all' && row.user_id !== selectedUserId) return false;
      if (!q) return true;
      const u = userMap.get(row.user_id);
      const userMatch =
        (u?.display_name || '').toLowerCase().includes(q) ||
        (u?.login_id || '').toLowerCase().includes(q);
      const dateMatch = row.activity_date.toLowerCase().includes(q);
      const appMatch = Object.keys(row.app_breakdown || {}).some((a) =>
        a.toLowerCase().includes(q)
      );
      return userMatch || dateMatch || appMatch;
    });
  }, [activities, selectedUserId, searchQuery, userMap]);

  // 1. User-to-User Comparison Aggregates
  const userComparison = useMemo(() => {
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        loginId: string;
        deviceType: string;
        totalMins: number;
        daysActive: number;
        apps: Record<string, number>;
      }
    >();

    // Seed all tracked/selected users so even 0m devices show clearly in comparison
    for (const u of users) {
      if (selectedUserId !== 'all' && u.id !== selectedUserId) continue;
      if (
        searchQuery.trim() &&
        !u.display_name.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
        !u.login_id.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        continue;
      }
      map.set(u.id, {
        userId: u.id,
        name: u.display_name,
        loginId: u.login_id,
        deviceType: u.device_type,
        totalMins: 0,
        daysActive: 0,
        apps: {}
      });
    }

    for (const row of filteredRows) {
      const u = userMap.get(row.user_id);
      const entry = map.get(row.user_id) || {
        userId: row.user_id,
        name: u?.display_name || row.user_id,
        loginId: u?.login_id || '',
        deviceType: u?.device_type || 'sim_mobile',
        totalMins: 0,
        daysActive: 0,
        apps: {}
      };
      entry.totalMins += row.total_screen_minutes || 0;
      entry.daysActive += 1;
      for (const [app, mins] of Object.entries(parseAppBreakdown(row.app_breakdown).apps)) {
        entry.apps[app] = (entry.apps[app] || 0) + (Number(mins) || 0);
      }
      map.set(row.user_id, entry);
    }

    return Array.from(map.values()).sort((a, b) => b.totalMins - a.totalMins);
  }, [users, filteredRows, userMap, selectedUserId, searchQuery]);

  // 2. Platform Breakdown Aggregates
  const platformTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const row of filteredRows) {
      for (const [app, mins] of Object.entries(parseAppBreakdown(row.app_breakdown).apps)) {
        totals[app] = (totals[app] || 0) + (Number(mins) || 0);
      }
    }
    return Object.entries(totals)
      .map(([name, mins]) => ({ name, mins }))
      .sort((a, b) => b.mins - a.mins);
  }, [filteredRows]);

  // 3. Daily Trend Graph Series
  const dailyTrend = useMemo(() => {
    const byDate = new Map<string, { date: string; totalMins: number; topApp: string; apps: Record<string, number> }>();
    for (const row of filteredRows) {
      const existing = byDate.get(row.activity_date) || {
        date: row.activity_date,
        totalMins: 0,
        topApp: '',
        apps: {}
      };
      existing.totalMins += row.total_screen_minutes || 0;
      for (const [app, mins] of Object.entries(parseAppBreakdown(row.app_breakdown).apps)) {
        existing.apps[app] = (existing.apps[app] || 0) + (Number(mins) || 0);
      }
      byDate.set(row.activity_date, existing);
    }
    return Array.from(byDate.values())
      .map((d) => {
        const top = Object.entries(d.apps).sort((a, b) => b[1] - a[1])[0];
        return { ...d, topApp: top ? `${top[0]} (${formatMins(top[1])})` : '—' };
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [filteredRows]);

  const grandTotalMins = useMemo(
    () => filteredRows.reduce((acc, r) => acc + (r.total_screen_minutes || 0), 0),
    [filteredRows]
  );

  const maxUserMins = Math.max(1, ...userComparison.map((u) => u.totalMins));
  const maxDayMins = Math.max(1, ...dailyTrend.map((d) => d.totalMins));
  const topUser = userComparison[0] || null;
  const topPlatform = platformTotals[0] || null;
  const avgDailyMins =
    dailyTrend.length > 0 ? Math.round(grandTotalMins / dailyTrend.length) : 0;

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6">
      <MessengerSubNav version="1.3.0" />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-black">Supabase Cloud DB Required for Multi-Day Social Reports</p>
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

      {/* Hero Control Bar: Daily / Weekly / Monthly / Total + Search & User Filter */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="mb-6 rounded-2xl border border-violet-200/80 bg-gradient-to-br from-stone-950 via-[#151226] to-[#075E54] p-4 text-white shadow-lg sm:p-6"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              Live User Comparison &amp; Animated Analytics
            </div>
            <h1 className="mt-2 text-xl font-black tracking-tight sm:text-2xl">
              Social Activity Report
            </h1>
            <p className="mt-0.5 text-xs text-emerald-100/80">
              Compare Instagram, YouTube, Facebook, WhatsApp &amp; screen time across all approved devices.
            </p>
          </div>

          {/* Animated Range Selector Pills */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white/10 p-1.5 backdrop-blur">
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`relative rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    active ? 'text-stone-950' : 'text-white/80 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="socialReportRangePill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-amber-400 shadow-md"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & User Filter Strip */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs backdrop-blur sm:col-span-2">
            <Search className="h-4 w-4 shrink-0 text-amber-300" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user name, login ID, date (YYYY-MM-DD), or app (Instagram, YouTube)..."
              className="w-full min-w-0 bg-transparent text-xs text-white placeholder:text-white/60 outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs backdrop-blur">
              <Filter className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full bg-transparent text-xs font-bold text-white outline-none [&>option]:text-stone-900"
              >
                <option value="all">All Users (Compare)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.display_name} ({u.login_id})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => loadReport(range)}
              title="Refresh Report"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#00A884] text-white shadow hover:bg-[#008F6F] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </motion.div>

      {/* 4 Animated KPI Highlight Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          {
            label: `${RANGE_OPTIONS.find((r) => r.id === range)?.label} Screen Time`,
            value: formatMins(grandTotalMins),
            sub: `${filteredRows.length} daily log(s)`,
            icon: Clock,
            color: 'from-violet-600 to-indigo-600'
          },
          {
            label: 'Most Active User',
            value: topUser && topUser.totalMins > 0 ? topUser.name : 'No Data Yet',
            sub: topUser && topUser.totalMins > 0 ? `${formatMins(topUser.totalMins)} active` : 'Waiting for sync',
            icon: Crown,
            color: 'from-amber-500 to-orange-600'
          },
          {
            label: 'Top Social Platform',
            value: topPlatform ? topPlatform.name : '—',
            sub: topPlatform
              ? `${formatMins(topPlatform.mins)} (${Math.round(
                  (topPlatform.mins / Math.max(1, grandTotalMins)) * 100
                )}% share)`
              : 'Instagram / YouTube / FB',
            icon: Award,
            color: 'from-pink-500 to-rose-600'
          },
          {
            label: 'Daily Average',
            value: formatMins(avgDailyMins),
            sub: `${users.length} configured device(s)`,
            icon: TrendingUp,
            color: 'from-emerald-500 to-teal-600'
          }
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.06 }}
              className="relative overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.color}`} />
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-bold text-stone-500">{card.label}</span>
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${card.color} text-white shadow-xs`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 truncate text-lg font-black text-stone-950 sm:text-xl">
                {card.value}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-stone-500">{card.sub}</p>
            </motion.div>
          );
        })}
      </div>

      {/* ANIMATED GRAPH SECTION: USER COMPARISON + DAILY TREND */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        {/* GRAPH 1: Animated User-to-User Comparison Chart */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
                <Users className="h-4 w-4 text-violet-600" />
                User-to-User Social Activity Comparison
              </h2>
              <p className="text-[11px] text-stone-500">
                Ranked highest to lowest — compare who spends the most time on social apps
              </p>
            </div>
            <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-black text-violet-800">
              {RANGE_OPTIONS.find((r) => r.id === range)?.sub}
            </span>
          </div>

          {userComparison.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-8 text-center text-xs text-stone-500">
              No matching users found.
            </div>
          ) : (
            <div className="space-y-4">
              {userComparison.map((u, idx) => {
                const widthPct =
                  u.totalMins > 0 ? Math.max(6, Math.round((u.totalMins / maxUserMins) * 100)) : 2;
                const sharePct =
                  grandTotalMins > 0 ? Math.round((u.totalMins / grandTotalMins) * 100) : 0;
                const topApps = Object.entries(u.apps)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4);

                return (
                  <motion.div
                    key={`${range}-${u.userId}`}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: idx * 0.06 }}
                    className={`rounded-xl border p-3.5 transition ${
                      idx === 0 && u.totalMins > 0
                        ? 'border-amber-300 bg-amber-50/40 shadow-2xs'
                        : 'border-stone-100 bg-stone-50/60'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                            idx === 0 && u.totalMins > 0
                              ? 'bg-amber-400 text-stone-950'
                              : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-black text-stone-950">{u.name}</p>
                          <p className="truncate text-[10px] text-stone-500">
                            @{u.loginId} • {u.daysActive} active day(s)
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="rounded-lg bg-stone-950 px-2.5 py-1 font-mono text-xs font-black text-amber-400">
                          {formatMins(u.totalMins)}
                        </span>
                        <p className="mt-0.5 text-[10px] font-bold text-stone-500">
                          {sharePct}% of team
                        </p>
                      </div>
                    </div>

                    {/* Animated Progress Comparison Bar */}
                    <div className="h-3.5 w-full overflow-hidden rounded-full bg-stone-200/80 p-0.5">
                      <motion.div
                        key={`bar-${range}-${u.userId}-${u.totalMins}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${widthPct}%` }}
                        transition={{ type: 'spring', stiffness: 90, damping: 18, delay: idx * 0.08 }}
                        className="flex h-full overflow-hidden rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-amber-500 shadow-xs"
                      >
                        {topApps.length > 0 &&
                          topApps.map(([appName, mins]) => {
                            const segPct = Math.max(8, Math.round((mins / Math.max(1, u.totalMins)) * 100));
                            return (
                              <div
                                key={appName}
                                title={`${appName}: ${formatMins(mins)}`}
                                style={{
                                  width: `${segPct}%`,
                                  backgroundColor: getAppColor(appName).hex
                                }}
                                className="h-full border-r border-white/30 last:border-r-0"
                              />
                            );
                          })}
                      </motion.div>
                    </div>

                    {/* Top App Pills for this User */}
                    {topApps.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {topApps.map(([appName, mins]) => (
                          <span
                            key={appName}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              getAppColor(appName).badge
                            }`}
                          >
                            {appName}: {formatMins(mins)}
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* GRAPH 2: Animated Daily Column Graph + Platform Breakdown */}
        <div className="space-y-6">
          {/* Animated Vertical Column Graph */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
                  <BarChart3 className="h-4 w-4 text-emerald-600" />
                  Animated Daily Activity Graph
                </h2>
                <p className="text-[11px] text-stone-500">
                  Tap or hover any bar to inspect exact daily screen time &amp; top app
                </p>
              </div>
              <Calendar className="h-4 w-4 text-stone-400" />
            </div>

            {dailyTrend.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-10 text-center text-xs text-stone-500">
                No activity logs recorded for this period yet. Once approved Android devices sync Usage Access, animated daily bars will appear here.
              </div>
            ) : (
              <div>
                <div className="relative flex h-52 items-end gap-2 rounded-xl border border-stone-100 bg-gradient-to-b from-stone-50/70 to-white px-3 pb-2 pt-8">
                  {/* Subtle horizontal gridlines */}
                  <div className="pointer-events-none absolute inset-x-3 top-8 border-t border-dashed border-stone-200/80" />
                  <div className="pointer-events-none absolute inset-x-3 top-1/2 border-t border-dashed border-stone-200/80" />

                  {dailyTrend.map((day, idx) => {
                    const heightPct = Math.max(8, Math.round((day.totalMins / maxDayMins) * 100));
                    const isHovered = hoveredDay === day.date;
                    return (
                      <div
                        key={`${range}-${day.date}`}
                        onMouseEnter={() => setHoveredDay(day.date)}
                        onMouseLeave={() => setHoveredDay(null)}
                        onClick={() => setHoveredDay(isHovered ? null : day.date)}
                        className="relative flex h-full flex-1 flex-col items-center justify-end gap-1.5 cursor-pointer"
                      >
                        <AnimatePresence>
                          {isHovered && (
                            <motion.div
                              initial={{ opacity: 0, y: 6, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 4 }}
                              className="absolute -top-7 z-20 whitespace-nowrap rounded-lg bg-stone-950 px-2.5 py-1 text-[10px] font-bold text-amber-300 shadow-lg"
                            >
                              {day.date}: {formatMins(day.totalMins)} • {day.topApp}
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <motion.div
                          key={`col-${range}-${day.date}-${day.totalMins}`}
                          initial={{ height: 0 }}
                          animate={{ height: `${heightPct}%` }}
                          transition={{
                            type: 'spring',
                            stiffness: 110,
                            damping: 16,
                            delay: idx * 0.05
                          }}
                          className={`w-full max-w-[38px] rounded-t-xl transition-shadow ${
                            isHovered
                              ? 'bg-gradient-to-t from-[#075E54] via-[#00A884] to-amber-400 shadow-md ring-2 ring-amber-400/60'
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

          {/* GRAPH 3: Animated Platform Breakdown */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-stone-950">
              <Activity className="h-4 w-4 text-pink-600" />
              Social Media Platform Breakdown
            </h2>

            {platformTotals.length === 0 ? (
              <p className="py-4 text-center text-xs text-stone-400">
                Waiting for app breakdown data (Instagram, YouTube, Facebook, WhatsApp...)
              </p>
            ) : (
              <div className="space-y-3">
                {platformTotals.slice(0, 7).map((plat, idx) => {
                  const pct = Math.max(
                    4,
                    Math.round((plat.mins / Math.max(1, grandTotalMins)) * 100)
                  );
                  const style = getAppColor(plat.name);
                  return (
                    <div key={`${range}-${plat.name}`}>
                      <div className="mb-1 flex items-center justify-between text-xs font-bold text-stone-800">
                        <span>{plat.name}</span>
                        <span className="font-mono text-stone-600">
                          {formatMins(plat.mins)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ type: 'spring', stiffness: 100, damping: 18, delay: idx * 0.05 }}
                          className={`h-full rounded-full bg-gradient-to-r ${style.bar}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DETAILED DAILY REPORT TABLE */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-stone-950">
              <TableIcon className="h-4 w-4 text-emerald-700" />
              Detailed Daily App Activity Table (Real App Names)
            </h2>
            <p className="text-[11px] text-stone-500">
              Showing {filteredRows.length} daily record(s) from Supabase • Every individual app split cleanly
            </p>
          </div>
          <Link
            href="/admin/messenger/tracking"
            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-emerald-50 hover:text-emerald-900"
          >
            <Smartphone className="h-3.5 w-3.5" /> View Live GPS Map →
          </Link>
        </div>

        {/* Honest Platform Tracking Capability Info */}
        <div className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950">
          <strong>Platform Note:</strong>{' '}
          <span className="font-bold text-emerald-800">Android APK (v1.5+)</span> tracks{' '}
          <strong>all installed apps</strong> (Instagram, YouTube, Meesho, WhatsApp, SecureComm, etc.).{' '}
          <span className="font-bold text-amber-900">iPhone / Web PWA</span> can only track{' '}
          <strong>SecureComm</strong> time because Apple iOS blocks Safari/PWAs from reading other apps like Instagram or Meesho (use Apple Screen Time Family Sharing for iPhone third-party apps).
        </div>

        {filteredRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-10 text-center text-xs text-stone-500">
            No daily records found for the selected filter. Approved Android devices with Usage Access automatically upload per-app usage summaries to Supabase.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-stone-950 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <th className="px-3.5 py-3">Date</th>
                  <th className="px-3.5 py-3">User / Device</th>
                  <th className="px-3.5 py-3">Total Screen Time</th>
                  <th className="px-3.5 py-3">All Apps Used (Exact Breakdown)</th>
                  <th className="px-3.5 py-3">Tracking Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredRows.map((row) => {
                  const u = userMap.get(row.user_id);
                  const realApps = Object.entries(parseAppBreakdown(row.app_breakdown).apps).sort(
                    (a, b) => b[1] - a[1]
                  );
                  const isAndroidApk = row.source === 'android_apk';

                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-emerald-50/50"
                    >
                      <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono font-bold text-stone-800">
                        {row.activity_date}
                      </td>
                      <td className="px-3.5 py-3 align-top">
                        <p className="font-bold text-stone-950">
                          {u?.display_name || row.user_id}
                        </p>
                        {u?.login_id && (
                          <p className="text-[10px] text-stone-500">@{u.login_id}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        <span className="rounded-full bg-violet-100 px-2.5 py-1 font-mono text-[11px] font-black text-violet-900">
                          {formatMins(row.total_screen_minutes)}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 align-top">
                        {realApps.length === 0 ? (
                          <span className="text-stone-400">No app breakdown yet</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {realApps.map(([appName, mins]) => {
                              const st = getAppColor(appName);
                              return (
                                <span
                                  key={appName}
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${st.badge}`}
                                >
                                  <span>{appName}</span>
                                  <span className="font-mono font-black opacity-85">
                                    {formatMins(mins)}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        {isAndroidApk ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                            Android APK • All Apps
                          </span>
                        ) : (
                          <span
                            title="Apple iOS / Web browsers only report SecureComm usage"
                            className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900"
                          >
                            iOS / Web • SecureComm Only
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
