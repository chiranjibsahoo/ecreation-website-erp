'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Battery,
  Calendar,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  Smartphone,
  Users,
  X
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';
import { getUsageForTimeWindow, parseAppBreakdown } from '@/lib/messenger/activityHelpers';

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

interface StopStay {
  kind: 'stop';
  id: string;
  lat: number;
  lng: number;
  arrivedAt: string;
  departedAt: string;
  durationMins: number;
  pointsCount: number;
  batteryPct: number;
  accuracy: number;
  isCurrent: boolean;
}

interface GapInterval {
  kind: 'gap';
  id: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  startAt: string;
  endAt: string;
  durationMins: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  waypointsCount: number;
  isLiveTransit: boolean;
  travelMode: string;
}

type TimelineItem = StopStay | GapInterval;

function toIstDateKey(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  return new Date(ms + 19800_000).toISOString().slice(0, 10);
}

function estimateTravelMode(
  distanceKm: number,
  durationMins: number,
  maxSpeedKmh: number,
  isLiveTransit: boolean
): string {
  if (distanceKm < 0.25) return isLiveTransit ? 'Short Walk' : 'Stationary / Local Gap';
  const hrs = Math.max(durationMins / 60, 0.02);
  const avgKmh = distanceKm / hrs;
  const peak = Math.max(avgKmh, maxSpeedKmh);
  if (peak < 6.5 && avgKmh < 6.0) return 'Walking (On Foot)';
  if (avgKmh < 13 && peak < 22) return 'E-Rickshaw / Cycle / Slow Auto';
  if (avgKmh <= 34 && peak <= 52) return 'Auto / City Bus / E-Rickshaw';
  if (avgKmh <= 65 && peak <= 85) return 'Bike / Cab / Car / Fast Bus';
  return 'Metro / Highway Cab / Express';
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

interface UserGpsSummary {
  user: TrackedUser;
  logs: GpsLog[];
  stops: StopStay[];
  trips: GapInterval[];
  timeline: TimelineItem[];
  totalStayMins: number;
  totalGapMins: number;
  totalDistanceKm: number;
  firstPingAt: string | null;
  lastPingAt: string | null;
  longestStop: StopStay | null;
  latestStop: StopStay | null;
  totalScreenMins: number;
  mergedApps: Record<string, number>;
  activityByDate: Record<string, DailyActivity>;
}

function appBarColor(appName: string): string {
  const n = appName.toLowerCase();
  if (n.includes('instagram')) return 'bg-pink-500';
  if (n.includes('youtube')) return 'bg-red-600';
  if (n.includes('facebook')) return 'bg-blue-600';
  if (n.includes('whatsapp')) return 'bg-emerald-500';
  if (n.includes('snapchat')) return 'bg-amber-400';
  if (n.includes('chrome') || n.includes('browser')) return 'bg-sky-500';
  if (n.includes('telegram')) return 'bg-cyan-500';
  if (n.includes('game') || n.includes('bgmi') || n.includes('free fire') || n.includes('roblox')) {
    return 'bg-purple-600';
  }
  return 'bg-violet-600';
}

type DateRangeKey = 'today' | 'yesterday' | 'weekly' | 'all';

function formatMins(mins: number): string {
  if (!mins || mins <= 0) return '< 1m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface RawCluster extends StopStay {
  maxSpeedKmh: number;
}

function buildStopTimeline(logsDesc: GpsLog[]): {
  stops: StopStay[];
  trips: GapInterval[];
  timeline: TimelineItem[];
  totalDistanceKm: number;
  totalGapMins: number;
  firstPingAt: string | null;
  lastPingAt: string | null;
} {
  if (!logsDesc || logsDesc.length === 0) {
    return {
      stops: [],
      trips: [],
      timeline: [],
      totalDistanceKm: 0,
      totalGapMins: 0,
      firstPingAt: null,
      lastPingAt: null
    };
  }
  const asc = [...logsDesc].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const rawClusters: RawCluster[] = [];
  let totalMeters = 0;

  for (let i = 0; i < asc.length; i++) {
    const pt = asc[i];
    const ptKmh = pt.speed > 0 && pt.speed < 60 ? Number((pt.speed * 3.6).toFixed(1)) : 0;
    if (i > 0) {
      const d = distanceMeters(asc[i - 1].lat, asc[i - 1].lng, pt.lat, pt.lng);
      if (d >= 15 && d <= 200_000) totalMeters += d;
    }

    const last = rawClusters[rawClusters.length - 1];
    // 150m indoor-drift tolerance (or accuracy radius up to 250m) so staying in one building never splits into fake stops
    const mergeRadius = Math.min(250, Math.max(150, pt.accuracy || 0, last?.accuracy || 0));
    if (last && distanceMeters(last.lat, last.lng, pt.lat, pt.lng) <= mergeRadius) {
      last.departedAt = pt.recorded_at;
      last.pointsCount += 1;
      last.maxSpeedKmh = Math.max(last.maxSpeedKmh, ptKmh);
      last.batteryPct = pt.battery_pct >= 0 ? pt.battery_pct : last.batteryPct;
      last.durationMins = Math.max(
        1,
        Math.round((Date.parse(last.departedAt) - Date.parse(last.arrivedAt)) / 60000)
      );
    } else {
      rawClusters.push({
        kind: 'stop',
        id: pt.id,
        lat: pt.lat,
        lng: pt.lng,
        arrivedAt: pt.recorded_at,
        departedAt: pt.recorded_at,
        durationMins: 1,
        pointsCount: 1,
        batteryPct: pt.battery_pct,
        accuracy: pt.accuracy,
        isCurrent: false,
        maxSpeedKmh: ptKmh
      });
    }
  }

  // Collapse middle brief pass-through waypoints (< 4 mins & single/moving pings while speed > 5 km/h or moved further)
  // into unified Going / Return Transit Legs instead of showing 15 clutter 1m road stops!
  const realStops: StopStay[] = [];
  const timelineAsc: TimelineItem[] = [];
  const tripsAsc: GapInterval[] = [];
  let totalGapMins = 0;

  let i = 0;
  while (i < rawClusters.length) {
    const cur = rawClusters[i];
    const isEndpoint = i === 0 || i === rawClusters.length - 1;
    const isRealStay = isEndpoint || cur.durationMins >= 4;

    if (isRealStay) {
      const stopClean: StopStay = {
        kind: 'stop',
        id: cur.id,
        lat: cur.lat,
        lng: cur.lng,
        arrivedAt: cur.arrivedAt,
        departedAt: cur.departedAt,
        durationMins: cur.durationMins,
        pointsCount: cur.pointsCount,
        batteryPct: cur.batteryPct,
        accuracy: cur.accuracy,
        isCurrent: false
      };

      if (realStops.length > 0) {
        const prev = realStops[realStops.length - 1];
        const directKm = Number((distanceMeters(prev.lat, prev.lng, stopClean.lat, stopClean.lng) / 1000).toFixed(2));
        const gapMins = Math.max(1, Math.round((Date.parse(stopClean.arrivedAt) - Date.parse(prev.departedAt)) / 60000));
        if (gapMins >= 10 || directKm >= 0.4) {
          totalGapMins += gapMins;
          const hrs = Math.max(gapMins / 60, 0.02);
          const estRoadKm = directKm > 0.2 ? Number((directKm * 1.18).toFixed(2)) : directKm;
          const avgSpeedKmh = Number((estRoadKm / hrs).toFixed(1));
          const trip: GapInterval = {
            kind: 'gap',
            id: `trip-${prev.id}-${stopClean.id}`,
            fromLat: prev.lat,
            fromLng: prev.lng,
            toLat: stopClean.lat,
            toLng: stopClean.lng,
            startAt: prev.departedAt,
            endAt: stopClean.arrivedAt,
            durationMins: gapMins,
            distanceKm: estRoadKm,
            avgSpeedKmh,
            maxSpeedKmh: 0,
            waypointsCount: 0,
            isLiveTransit: false,
            travelMode: estimateTravelMode(estRoadKm, gapMins, 0, false)
          };
          tripsAsc.push(trip);
          timelineAsc.push(trip);
        }
      }

      realStops.push(stopClean);
      timelineAsc.push(stopClean);
      i += 1;
    } else {
      // Collect consecutive moving road waypoints into a single live Transit Leg leading to the next real Stay!
      const prev = realStops[realStops.length - 1];
      let roadMeters = 0;
      let maxSpd = cur.maxSpeedKmh;
      let wpCount = 0;
      let prevLat = prev ? prev.lat : cur.lat;
      let prevLng = prev ? prev.lng : cur.lng;

      let j = i;
      while (j < rawClusters.length - 1 && rawClusters[j].durationMins < 4) {
        const wp = rawClusters[j];
        roadMeters += distanceMeters(prevLat, prevLng, wp.lat, wp.lng);
        prevLat = wp.lat;
        prevLng = wp.lng;
        maxSpd = Math.max(maxSpd, wp.maxSpeedKmh);
        wpCount += wp.pointsCount;
        j += 1;
      }

      const nextReal = rawClusters[j];
      roadMeters += distanceMeters(prevLat, prevLng, nextReal.lat, nextReal.lng);
      const distKm = Number((roadMeters / 1000).toFixed(2));
      const startAt = prev ? prev.departedAt : cur.arrivedAt;
      const endAt = nextReal.arrivedAt;
      const durationMins = Math.max(1, Math.round((Date.parse(endAt) - Date.parse(startAt)) / 60000));
      const avgSpeedKmh = Number((distKm / Math.max(durationMins / 60, 0.02)).toFixed(1));
      totalGapMins += durationMins;

      const liveTrip: GapInterval = {
        kind: 'gap',
        id: `trip-${prev ? prev.id : 'start'}-${nextReal.id}`,
        fromLat: prev ? prev.lat : cur.lat,
        fromLng: prev ? prev.lng : cur.lng,
        toLat: nextReal.lat,
        toLng: nextReal.lng,
        startAt,
        endAt,
        durationMins,
        distanceKm: distKm,
        avgSpeedKmh,
        maxSpeedKmh: maxSpd,
        waypointsCount: wpCount,
        isLiveTransit: true,
        travelMode: estimateTravelMode(distKm, durationMins, maxSpd, true)
      };
      tripsAsc.push(liveTrip);
      timelineAsc.push(liveTrip);
      i = j;
    }
  }

  if (realStops.length > 0) {
    realStops[realStops.length - 1].isCurrent = true;
  }

  return {
    stops: [...realStops].reverse(),
    trips: [...tripsAsc].reverse(),
    timeline: [...timelineAsc].reverse(),
    totalDistanceKm: Number((totalMeters / 1000).toFixed(2)),
    totalGapMins,
    firstPingAt: asc[0].recorded_at,
    lastPingAt: asc[asc.length - 1].recorded_at
  };
}

export default function AdminMessengerGpsReportPage() {
  const [range, setRange] = useState<DateRangeKey>('today');
  const [customDate, setCustomDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [stopSearchQuery, setStopSearchQuery] = useState('');
  const [users, setUsers] = useState<TrackedUser[]>([]);
  const [gpsLogs, setGpsLogs] = useState<GpsLog[]>([]);
  const [dailyActivities, setDailyActivities] = useState<DailyActivity[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [previewStopId, setPreviewStopId] = useState<string | null>(null);
  const [usageModal, setUsageModal] = useState<{
    userName: string;
    dateLabel: string;
    contextLabel: string;
    totalMins: number;
    appBreakdown: Record<string, number>;
  } | null>(null);
  const [addressMap, setAddressMap] = useState<Record<string, { placeName: string; fullAddress: string }>>({});
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async (r: DateRangeKey, dateVal: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ mode: 'gps_report', range: r });
      if (dateVal) params.set('date', dateVal);
      const res = await fetch(`/api/messenger/telemetry?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setUsers(data.users || []);
      setGpsLogs(data.gpsLogs || []);
      setDailyActivities(data.dailyActivities || []);
      setStorageWarning(data.storageHealth?.warning || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(range, customDate);
  }, [range, customDate, loadReport]);

  useEffect(() => {
    if (customDate || range !== 'today') return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadReport('today', '');
      }
    }, 30000);
    return () => clearInterval(t);
  }, [range, customDate, loadReport]);

  // Build User-Wise Summary Table rows
  const userSummaries = useMemo<UserGpsSummary[]>(() => {
    const logsByUser = new Map<string, GpsLog[]>();
    for (const log of gpsLogs) {
      const list = logsByUser.get(log.user_id) || [];
      list.push(log);
      logsByUser.set(log.user_id, list);
    }

    const actsByUser = new Map<string, DailyActivity[]>();
    for (const act of dailyActivities) {
      const list = actsByUser.get(act.user_id) || [];
      list.push(act);
      actsByUser.set(act.user_id, list);
    }

    return users
      .map((user) => {
        const logs = logsByUser.get(user.id) || [];
        const acts = actsByUser.get(user.id) || [];
        const { stops, trips, timeline, totalDistanceKm, totalGapMins, firstPingAt, lastPingAt } =
          buildStopTimeline(logs);
        const totalStayMins = stops.reduce((acc, s) => acc + s.durationMins, 0);
        const longestStop =
          stops.length > 0
            ? stops.reduce((best, cur) => (cur.durationMins > best.durationMins ? cur : best), stops[0])
            : null;

        let totalScreenMins = 0;
        const mergedApps: Record<string, number> = {};
        const activityByDate: Record<string, DailyActivity> = {};
        for (const a of acts) {
          totalScreenMins += a.total_screen_minutes || 0;
          activityByDate[a.activity_date] = a;
          const parsed = parseAppBreakdown(a.app_breakdown);
          for (const [appName, mins] of Object.entries(parsed.apps)) {
            mergedApps[appName] = (mergedApps[appName] || 0) + mins;
          }
        }

        return {
          user,
          logs,
          stops,
          trips,
          timeline,
          totalStayMins,
          totalGapMins,
          totalDistanceKm,
          firstPingAt,
          lastPingAt,
          longestStop,
          latestStop: stops[0] || null,
          totalScreenMins,
          mergedApps,
          activityByDate
        };
      })
      .sort((a, b) => b.logs.length - a.logs.length || b.totalStayMins - a.totalStayMins);
  }, [users, gpsLogs, dailyActivities]);

  const selectedSummary = useMemo(
    () => (selectedUserId ? userSummaries.find((s) => s.user.id === selectedUserId) || null : null),
    [selectedUserId, userSummaries]
  );

  // Reverse-geocode latest & longest stops for table + all stops for selected user
  useEffect(() => {
    const coords: { key: string; lat: number; lng: number }[] = [];
    const seen = new Set<string>();
    const enqueue = (lat: number, lng: number) => {
      const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (seen.has(key) || addressMap[key]) return;
      seen.add(key);
      coords.push({ key, lat, lng });
    };

    if (selectedSummary) {
      for (const s of selectedSummary.stops.slice(0, 20)) {
        enqueue(s.lat, s.lng);
      }
    } else {
      for (const row of userSummaries) {
        if (row.latestStop) enqueue(row.latestStop.lat, row.latestStop.lng);
        if (row.longestStop) enqueue(row.longestStop.lat, row.longestStop.lng);
      }
    }

    if (coords.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const item of coords) {
        if (cancelled) break;
        try {
          const res = await fetch(
            `/api/messenger/geocode?lat=${encodeURIComponent(item.lat)}&lng=${encodeURIComponent(item.lng)}`
          );
          if (!res.ok) continue;
          const data = (await res.json()) as { placeName?: string; fullAddress?: string };
          if (!cancelled && data.fullAddress) {
            setAddressMap((prev) => ({
              ...prev,
              [item.key]: {
                placeName: data.placeName || data.fullAddress || '',
                fullAddress: data.fullAddress || ''
              }
            }));
          }
        } catch {
          // ignore
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userSummaries, selectedSummary, addressMap]);

  // Filtered user-wise table rows (matches name, login ID, mobile, or resolved address)
  const filteredUserRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return userSummaries;
    return userSummaries.filter((row) => {
      const u = row.user;
      if (
        u.display_name.toLowerCase().includes(q) ||
        u.login_id.toLowerCase().includes(q) ||
        (u.mobile_number || '').toLowerCase().includes(q)
      ) {
        return true;
      }
      return row.stops.some((s) => {
        const key = `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`;
        const addr = addressMap[key];
        return (
          addr?.placeName.toLowerCase().includes(q) || addr?.fullAddress.toLowerCase().includes(q)
        );
      });
    });
  }, [userSummaries, searchQuery, addressMap]);

  // Filtered timeline (stops + unpinged offline/transit gaps) inside selected user detail view
  const filteredSelectedTimeline = useMemo(() => {
    if (!selectedSummary) return [];
    const q = stopSearchQuery.trim().toLowerCase();
    if (!q) return selectedSummary.timeline;
    return selectedSummary.timeline.filter((item) => {
      if (item.kind === 'gap') {
        const fromAddr = addressMap[`${item.fromLat.toFixed(4)},${item.fromLng.toFixed(4)}`];
        const toAddr = addressMap[`${item.toLat.toFixed(4)},${item.toLng.toFixed(4)}`];
        return (
          'offline gap no ping'.includes(q) ||
          fromAddr?.placeName.toLowerCase().includes(q) ||
          fromAddr?.fullAddress.toLowerCase().includes(q) ||
          toAddr?.placeName.toLowerCase().includes(q) ||
          toAddr?.fullAddress.toLowerCase().includes(q)
        );
      }
      const key = `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`;
      const addr = addressMap[key];
      const coordsText = `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`;
      return (
        addr?.placeName.toLowerCase().includes(q) ||
        addr?.fullAddress.toLowerCase().includes(q) ||
        coordsText.includes(q)
      );
    });
  }, [selectedSummary, stopSearchQuery, addressMap]);

  // Overall KPIs
  const kpis = useMemo(() => {
    const activeUsersCount = userSummaries.filter((r) => r.stops.length > 0).length;
    const totalStops = userSummaries.reduce((acc, r) => acc + r.stops.length, 0);
    const totalStayMins = userSummaries.reduce((acc, r) => acc + r.totalStayMins, 0);
    const totalDistanceKm = Number(
      userSummaries.reduce((acc, r) => acc + r.totalDistanceKm, 0).toFixed(2)
    );
    return { activeUsersCount, totalStops, totalStayMins, totalDistanceKm };
  }, [userSummaries]);

  const handleExportCsv = () => {
    const rows: string[][] = [
      [
        'User Name',
        'Login ID',
        'Entry Type',
        'Place / Trip Route',
        'Full Address / Travel Mode',
        'Arrived / Started At',
        'Left / Ended At',
        'Duration (Mins)',
        'Distance (km)',
        'Avg Speed (km/h)',
        'Latitude',
        'Longitude',
        'Battery %'
      ]
    ];

    const targetSummaries = selectedSummary ? [selectedSummary] : filteredUserRows;
    for (const s of targetSummaries) {
      for (const item of s.timeline) {
        if (item.kind === 'gap') {
          const fromAddr = addressMap[`${item.fromLat.toFixed(4)},${item.fromLng.toFixed(4)}`];
          const toAddr = addressMap[`${item.toLat.toFixed(4)},${item.toLng.toFixed(4)}`];
          rows.push([
            s.user.display_name,
            s.user.login_id,
            item.isLiveTransit ? 'LIVE TRIP' : 'TRANSIT / GAP',
            `${fromAddr?.placeName || item.fromLat.toFixed(4)} -> ${toAddr?.placeName || item.toLat.toFixed(4)}`,
            `${item.travelMode} (Est.)`,
            new Date(item.startAt).toLocaleString(),
            new Date(item.endAt).toLocaleString(),
            String(item.durationMins),
            String(item.distanceKm),
            String(item.avgSpeedKmh),
            item.toLat.toFixed(6),
            item.toLng.toFixed(6),
            ''
          ]);
        } else {
          const key = `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`;
          const addr = addressMap[key];
          rows.push([
            s.user.display_name,
            s.user.login_id,
            'STAY STOP',
            addr?.placeName || 'Location',
            addr?.fullAddress || `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`,
            new Date(item.arrivedAt).toLocaleString(),
            new Date(item.departedAt).toLocaleString(),
            String(item.durationMins),
            '',
            '',
            item.lat.toFixed(6),
            item.lng.toFixed(6),
            item.batteryPct >= 0 ? String(item.batteryPct) : ''
          ]);
        }
      }
    }

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gps-activity-report-${customDate || range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Multi-stop Google Maps route for selected user
  const selectedRouteUrl = useMemo(() => {
    if (!selectedSummary || selectedSummary.stops.length < 2) return '';
    const ordered = [...selectedSummary.stops].reverse().slice(-8);
    const origin = `${ordered[0].lat},${ordered[0].lng}`;
    const dest = `${ordered[ordered.length - 1].lat},${ordered[ordered.length - 1].lng}`;
    const waypoints = ordered
      .slice(1, -1)
      .map((s) => `${s.lat},${s.lng}`)
      .join('|');
    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}${
      waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''
    }`;
  }, [selectedSummary]);

  const maxStopMins = useMemo(() => {
    if (!selectedSummary || selectedSummary.stops.length === 0) return 1;
    return Math.max(1, ...selectedSummary.stops.map((s) => s.durationMins));
  }, [selectedSummary]);

  const previewStop = selectedSummary && previewStopId
    ? selectedSummary.stops.find((s) => s.id === previewStopId) || null
    : null;

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
      <MessengerSubNav version="1.7.3" />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <p className="font-black">Supabase Cloud DB Required for Permanent GPS History</p>
              <p className="mt-0.5 break-words text-amber-900/90">{storageWarning}</p>
            </div>
          </div>
          <Link
            href="/admin/messenger/users"
            className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-center text-xs font-bold text-white hover:bg-amber-700"
          >
            Check DB Setup →
          </Link>
        </div>
      )}

      {/* Header + Search + Date Range Filters */}
      <div className="mb-5 space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:mb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-stone-950 sm:text-lg">
              <Route className="h-5 w-5 text-emerald-600" />
              GPS Activity &amp; Stay Duration Report
            </h2>
            <p className="text-xs text-stone-500">
              Track where each user stayed, exact street address, arrival/departure time &amp; total dwell duration.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-800 hover:bg-emerald-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => loadReport(range, customDate)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#075E54] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#064C44] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Search + Range Pills + Date Picker */}
        <div className="grid grid-cols-1 gap-3 border-t border-stone-100 pt-3 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user name, login ID, mobile or location address..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pl-9 pr-3 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 lg:col-span-4">
            {(
              [
                { key: 'today', label: 'Today' },
                { key: 'yesterday', label: 'Yesterday' },
                { key: 'weekly', label: '7 Days' },
                { key: 'all', label: 'All Time' }
              ] as { key: DateRangeKey; label: string }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setCustomDate('');
                  setRange(opt.key);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
                  !customDate && range === opt.key
                    ? 'bg-[#075E54] text-white shadow-xs'
                    : 'bg-stone-100 text-stone-700 hover:bg-emerald-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 lg:col-span-3">
            <Calendar className="h-4 w-4 shrink-0 text-stone-400" />
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* 4 Compact KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            Active Devices
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">
            {kpis.activeUsersCount}
            <span className="ml-1 text-xs font-semibold text-stone-400">/ {users.length}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            <MapPin className="h-3.5 w-3.5 text-amber-600" />
            Locations Stopped
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">{kpis.totalStops}</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            <Clock className="h-3.5 w-3.5 text-indigo-600" />
            Total Stay Logged
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">{formatMins(kpis.totalStayMins)}</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            <Navigation className="h-3.5 w-3.5 text-teal-600" />
            Distance Covered
          </div>
          <p className="mt-1.5 text-2xl font-black text-stone-950">{kpis.totalDistanceKm} km</p>
        </div>
      </div>

      {/* VIEW 1: USER-WISE SUMMARY TABLE VIEW */}
      {!selectedSummary ? (
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
            <div>
              <h3 className="text-sm font-black text-stone-950">
                User-Wise GPS Activity Summary
              </h3>
              <p className="text-[11px] text-stone-500">
                Click any user row to view complete stop-by-stop stay duration &amp; exact locations.
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
              {filteredUserRows.length} user(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                  <th className="px-4 py-3">User / Device</th>
                  <th className="px-3 py-3 text-center">Stops</th>
                  <th className="px-3 py-3">Total Stay</th>
                  <th className="px-3 py-3">Mobile Use (Apps)</th>
                  <th className="px-3 py-3">Trips &amp; Travel Mode</th>
                  <th className="px-3 py-3">Current / Last Location</th>
                  <th className="px-3 py-3">Longest Stay</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loading && filteredUserRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-stone-400">
                      Loading GPS Activity Report...
                    </td>
                  </tr>
                ) : filteredUserRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-stone-500">
                      No matching users or GPS records found for this filter.
                    </td>
                  </tr>
                ) : (
                  filteredUserRows.map((row) => {
                    const latestKey = row.latestStop
                      ? `${row.latestStop.lat.toFixed(4)},${row.latestStop.lng.toFixed(4)}`
                      : '';
                    const latestAddr = latestKey ? addressMap[latestKey] : undefined;

                    const longestKey = row.longestStop
                      ? `${row.longestStop.lat.toFixed(4)},${row.longestStop.lng.toFixed(4)}`
                      : '';
                    const longestAddr = longestKey ? addressMap[longestKey] : undefined;

                    return (
                      <tr
                        key={row.user.id}
                        onClick={() => {
                          setSelectedUserId(row.user.id);
                          setStopSearchQuery('');
                          setPreviewStopId(null);
                        }}
                        className="cursor-pointer transition hover:bg-emerald-50/50"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#075E54] text-xs font-black text-white">
                              {row.user.display_name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-black text-stone-950">{row.user.display_name}</p>
                              <div className="flex items-center gap-1.5 text-[10px] text-stone-500">
                                <span>@{row.user.login_id}</span>
                                <span>•</span>
                                <span
                                  className={`font-bold ${
                                    row.user.gps_tracking_enabled ? 'text-emerald-700' : 'text-stone-400'
                                  }`}
                                >
                                  {row.user.gps_tracking_enabled ? 'GPS ON' : 'GPS OFF'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3.5 text-center">
                          <span className="inline-flex min-w-[2rem] items-center justify-center rounded-full bg-stone-100 px-2.5 py-0.5 font-black text-stone-900">
                            {row.stops.length}
                          </span>
                        </td>

                        <td className="px-3 py-3.5">
                          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-black text-emerald-900">
                            {row.stops.length > 0 ? formatMins(row.totalStayMins) : '—'}
                          </span>
                          {row.totalGapMins >= 10 && (
                            <p className="mt-1 text-[10px] font-semibold text-amber-700">
                              + {formatMins(row.totalGapMins)} unpinged gap
                            </p>
                          )}
                        </td>

                        <td className="px-3 py-3.5">
                          {row.totalScreenMins > 0 || Object.keys(row.mergedApps).length > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setUsageModal({
                                  userName: row.user.display_name,
                                  dateLabel: customDate || (range === 'today' ? 'Today' : range === 'yesterday' ? 'Yesterday' : range === 'weekly' ? 'Last 7 Days' : 'All Time'),
                                  contextLabel: 'Mobile Screen & App Usage Breakdown',
                                  totalMins: row.totalScreenMins,
                                  appBreakdown: row.mergedApps
                                });
                              }}
                              className="inline-flex flex-col items-start rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-left transition hover:bg-violet-100 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1 font-black text-violet-900">
                                <Activity className="h-3 w-3 text-violet-600" />
                                {formatMins(row.totalScreenMins)}
                              </span>
                              <span className="text-[10px] font-semibold text-violet-700 underline decoration-dotted">
                                {Object.keys(row.mergedApps).length} app(s) • Tap
                              </span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-stone-400">No app log</span>
                          )}
                        </td>

                        <td className="px-3 py-3.5">
                          {row.stops.length > 0 ? (
                            <div className="space-y-0.5">
                              <p className="font-black text-stone-900">
                                {row.trips.length} trip(s) • {row.totalDistanceKm} km
                              </p>
                              {row.trips[0] && (
                                <p className="text-[10px] font-bold text-indigo-700">
                                  {row.trips[0].travelMode}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>

                        <td className="max-w-[230px] px-3 py-3.5">
                          {row.latestStop ? (
                            <div>
                              <p className="truncate font-bold text-stone-900">
                                {latestAddr?.placeName ||
                                  `${row.latestStop.lat.toFixed(4)}, ${row.latestStop.lng.toFixed(4)}`}
                              </p>
                              <p className="truncate text-[10px] text-stone-500">
                                Last ping:{' '}
                                {new Date(row.latestStop.departedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </p>
                            </div>
                          ) : (
                            <span className="text-stone-400">No GPS logs in period</span>
                          )}
                        </td>

                        <td className="max-w-[200px] px-3 py-3.5">
                          {row.longestStop ? (
                            <div>
                              <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                                {formatMins(row.longestStop.durationMins)}
                              </span>
                              <p className="mt-0.5 truncate text-[10px] text-stone-600">
                                {longestAddr?.placeName ||
                                  `${row.longestStop.lat.toFixed(4)}, ${row.longestStop.lng.toFixed(4)}`}
                              </p>
                            </div>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-xl bg-stone-950 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-stone-800 cursor-pointer"
                          >
                            View Details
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
      ) : (
        /* VIEW 2: SELECTED USER STOP-BY-STOP DETAILS VIEW */
        <div className="space-y-4">
          {/* Back & User Summary Header */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserId(null);
                    setPreviewStopId(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All Users
                </button>
                <div>
                  <h3 className="text-base font-black text-stone-950">
                    {selectedSummary.user.display_name} — Detailed Stay Report
                  </h3>
                  <p className="text-xs text-stone-500">
                    @{selectedSummary.user.login_id} • {selectedSummary.stops.length} stop(s) •{' '}
                    <strong className="text-indigo-700">{selectedSummary.trips.length} trip(s)</strong> • Confirmed Stay:{' '}
                    <strong className="text-emerald-800">{formatMins(selectedSummary.totalStayMins)}</strong>
                    {selectedSummary.totalGapMins >= 10 && (
                      <>
                        {' '}
                        • Transit / Travel:{' '}
                        <strong className="text-amber-700">{formatMins(selectedSummary.totalGapMins)}</strong>
                      </>
                    )}{' '}
                    • Distance: <strong className="text-stone-800">{selectedSummary.totalDistanceKm} km</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedRouteUrl && (
                  <a
                    href={selectedRouteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-stone-950 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-stone-800"
                  >
                    <Route className="h-3.5 w-3.5" />
                    Full Route on Google Maps
                  </a>
                )}
                <Link
                  href="/admin/messenger/tracking"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#075E54] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#064C44]"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Open Live Map
                </Link>
              </div>
            </div>

            {/* Search inside user's stops */}
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={stopSearchQuery}
                onChange={(e) => setStopSearchQuery(e.target.value)}
                placeholder="Filter stops or transit trips by address, landmark (e.g. Devli, Panchsheel Park)..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pl-9 pr-3 text-xs text-stone-900 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            {selectedSummary.trips.some((t) => !t.isLiveTransit) && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] text-amber-950">
                <strong>Why some outside trips show &ldquo;Offline / Background GPS Blocked&rdquo;:</strong> On Android 11–14, if Location permission is set to <em>&ldquo;Only while using app&rdquo;</em> instead of <strong>&ldquo;Allow all the time&rdquo;</strong>, OS stops live GPS once SecureComm is minimized while travelling (e.g. Devli → Panchsheel Park). Update to <strong>APK v1.6.5</strong> and tap <strong>&ldquo;Allow All Time →&rdquo;</strong> on that mobile to record every 60s road waypoint + exact speed!
              </div>
            )}
          </div>

          {/* Optional Inline Map Preview when clicking "Map" on any stop */}
          {previewStop && (
            <div className="overflow-hidden rounded-2xl border border-emerald-300 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-stone-100 bg-emerald-50/70 px-4 py-2.5 text-xs">
                <span className="font-black text-emerald-950">
                  Location Preview:{' '}
                  {addressMap[`${previewStop.lat.toFixed(4)},${previewStop.lng.toFixed(4)}`]?.placeName ||
                    `${previewStop.lat.toFixed(5)}, ${previewStop.lng.toFixed(5)}`}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewStopId(null)}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Close Map
                </button>
              </div>
              <div className="relative h-72 w-full">
                <iframe
                  title="Stop Location Map Preview"
                  src={`https://maps.google.com/maps?q=${previewStop.lat},${previewStop.lng}&z=18&t=m&output=embed`}
                  className="h-full w-full border-0"
                  allowFullScreen
                />
              </div>
            </div>
          )}

          {/* Detailed Stop-by-Stop Stay Table */}
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-[10px] font-black uppercase tracking-wider text-stone-500">
                    <th className="px-4 py-3">Stop</th>
                    <th className="px-3 py-3">Exact Location &amp; Address</th>
                    <th className="px-3 py-3">Arrived → Left</th>
                    <th className="px-3 py-3">Stay Duration</th>
                    <th className="px-3 py-3">Mobile Use (Apps)</th>
                    <th className="px-3 py-3">Device Health</th>
                    <th className="px-4 py-3 text-right">Map</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredSelectedTimeline.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-stone-500">
                        No location stops recorded for {selectedSummary.user.display_name} in this date range.
                      </td>
                    </tr>
                  ) : (
                    filteredSelectedTimeline.map((item) => {
                      if (item.kind === 'gap') {
                        const fromAddr = addressMap[`${item.fromLat.toFixed(4)},${item.fromLng.toFixed(4)}`];
                        const toAddr = addressMap[`${item.toLat.toFixed(4)},${item.toLng.toFixed(4)}`];
                        const startT = new Date(item.startAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        });
                        const endT = new Date(item.endAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        });
                        const dateLabel = new Date(item.startAt).toLocaleDateString();
                        const dayIso = toIstDateKey(item.startAt);
                        const dayAct = selectedSummary.activityByDate[dayIso];
                        const dayTotalWindowMins = selectedSummary.timeline
                          .filter(
                            (t) =>
                              toIstDateKey(t.kind === 'gap' ? t.startAt : t.arrivedAt) === dayIso
                          )
                          .reduce((acc, t) => acc + t.durationMins, 0);
                        const winUsage = dayAct
                          ? getUsageForTimeWindow(
                              dayAct.app_breakdown,
                              dayAct.total_screen_minutes,
                              item.startAt,
                              item.endAt,
                              item.durationMins,
                              dayTotalWindowMins
                            )
                          : null;

                        return (
                          <tr
                            key={item.id}
                            className={item.isLiveTransit ? 'bg-indigo-50/75' : 'bg-amber-50/70'}
                          >
                            <td className="px-4 py-3 align-top">
                              <span
                                className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-black text-white ${
                                  item.isLiveTransit ? 'bg-indigo-600' : 'bg-amber-500'
                                }`}
                              >
                                {item.isLiveTransit ? 'TRIP' : 'GAP'}
                              </span>
                            </td>

                            <td className="max-w-[320px] px-3 py-3 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p
                                  className={`font-black ${
                                    item.isLiveTransit ? 'text-indigo-950' : 'text-amber-950'
                                  }`}
                                >
                                  {item.isLiveTransit
                                    ? 'Live Tracked Trip (Road Route)'
                                    : 'Transit / Offline Window (No Background GPS)'}
                                </p>
                              </div>
                              <p
                                className={`mt-1 text-[11px] leading-snug ${
                                  item.isLiveTransit ? 'text-indigo-900' : 'text-amber-900'
                                }`}
                              >
                                <strong>From ({startT}):</strong>{' '}
                                {fromAddr?.placeName || `${item.fromLat.toFixed(4)}, ${item.fromLng.toFixed(4)}`}
                              </p>
                              <p
                                className={`mt-0.5 text-[11px] leading-snug ${
                                  item.isLiveTransit ? 'text-indigo-900' : 'text-amber-900'
                                }`}
                              >
                                <strong>To ({endT}):</strong>{' '}
                                {toAddr?.placeName || `${item.toLat.toFixed(4)}, ${item.toLng.toFixed(4)}`}{' '}
                                ({item.distanceKm} km)
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                                  <Navigation className="h-2.5 w-2.5" />
                                  {item.travelMode} (Est.)
                                </span>
                                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-stone-700 ring-1 ring-stone-200">
                                  Avg {item.avgSpeedKmh} km/h
                                  {item.maxSpeedKmh > 0 ? ` • Max ${item.maxSpeedKmh} km/h` : ''}
                                </span>
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 align-top">
                              <p
                                className={`font-bold ${
                                  item.isLiveTransit ? 'text-indigo-950' : 'text-amber-950'
                                }`}
                              >
                                {startT} → {endT}
                              </p>
                              <p className="text-[10px] text-stone-500">{dateLabel}</p>
                            </td>

                            <td className="min-w-[140px] px-3 py-3 align-top">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 font-black ${
                                  item.isLiveTransit
                                    ? 'bg-indigo-100 text-indigo-950'
                                    : 'bg-amber-200 text-amber-950'
                                }`}
                              >
                                {formatMins(item.durationMins)}
                              </span>
                              <p
                                className={`mt-1 text-[10px] font-semibold ${
                                  item.isLiveTransit ? 'text-indigo-700' : 'text-amber-800'
                                }`}
                              >
                                {item.isLiveTransit
                                  ? `${item.waypointsCount} road waypoint(s)`
                                  : 'Unpinged transit window'}
                              </p>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 align-top">
                              {winUsage && winUsage.totalMins > 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUsageModal({
                                      userName: selectedSummary.user.display_name,
                                      dateLabel,
                                      contextLabel: `${startT} → ${endT} (${winUsage.isExactWindow ? 'Exact Window Usage' : 'Window Share'})`,
                                      totalMins: winUsage.totalMins,
                                      appBreakdown: winUsage.apps
                                    })
                                  }
                                  className="inline-flex flex-col items-start rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-left transition hover:bg-violet-100 cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1 font-black text-violet-900">
                                    <Activity className="h-3 w-3 text-violet-600" />
                                    {formatMins(winUsage.totalMins)}
                                  </span>
                                  <span className="text-[10px] font-semibold text-violet-700 underline decoration-dotted">
                                    {Object.keys(winUsage.apps).length} app(s) •{' '}
                                    {winUsage.isExactWindow ? 'Exact' : 'Est.'}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-stone-400">0m / No use</span>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 align-top text-[11px] text-stone-600">
                              {item.isLiveTransit ? (
                                <span className="font-semibold text-indigo-800">
                                  GPS Active ({item.waypointsCount} pts)
                                </span>
                              ) : (
                                <span className="text-amber-800">App / BG GPS paused</span>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                              <div className="inline-flex flex-col items-end gap-1">
                                <a
                                  href={`https://www.google.com/maps/dir/?api=1&origin=${item.fromLat},${item.fromLng}&destination=${item.toLat},${item.toLng}&travelmode=transit`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                                >
                                  <Route className="h-3 w-3" />
                                  Bus / Auto Route
                                </a>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const stop = item;
                      const stopNumber =
                        selectedSummary.stops.length -
                        selectedSummary.stops.findIndex((s) => s.id === stop.id);
                      const stopKey = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
                      const addr = addressMap[stopKey];
                      const pct = Math.max(8, Math.round((stop.durationMins / maxStopMins) * 100));
                      const arriveTime = new Date(stop.arrivedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      });
                      const departTime = new Date(stop.departedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      });
                      const dateLabel = new Date(stop.arrivedAt).toLocaleDateString();
                      const dayIso = toIstDateKey(stop.arrivedAt);
                      const dayAct = selectedSummary.activityByDate[dayIso];
                      const dayTotalWindowMins = selectedSummary.timeline
                        .filter(
                          (t) =>
                            toIstDateKey(t.kind === 'gap' ? t.startAt : t.arrivedAt) === dayIso
                        )
                        .reduce((acc, t) => acc + t.durationMins, 0);
                      const stopWinUsage = dayAct
                        ? getUsageForTimeWindow(
                            dayAct.app_breakdown,
                            dayAct.total_screen_minutes,
                            stop.arrivedAt,
                            stop.departedAt,
                            stop.durationMins,
                            dayTotalWindowMins
                          )
                        : null;

                      return (
                        <tr key={stop.id} className="hover:bg-emerald-50/35">
                          <td className="px-4 py-3.5 align-top">
                            <span
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-black text-white ${
                                stop.isCurrent ? 'bg-emerald-600' : 'bg-stone-800'
                              }`}
                            >
                              {stopNumber}
                            </span>
                            {stop.isCurrent && (
                              <span className="mt-1 block text-[9px] font-black uppercase text-emerald-700">
                                Current
                              </span>
                            )}
                          </td>

                          <td className="max-w-[300px] px-3 py-3.5 align-top">
                            <p className="font-black text-stone-950">
                              {addr?.placeName || 'Resolving location name...'}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-stone-600">
                              {addr?.fullAddress || `${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`}
                            </p>
                            <p className="mt-1 font-mono text-[10px] text-stone-400">
                              {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                            </p>
                          </td>

                          <td className="whitespace-nowrap px-3 py-3.5 align-top">
                            <p className="font-bold text-stone-900">
                              {arriveTime} → {departTime}
                            </p>
                            <p className="text-[10px] text-stone-500">{dateLabel}</p>
                          </td>

                          <td className="min-w-[140px] px-3 py-3.5 align-top">
                            <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 font-black text-emerald-900">
                              {formatMins(stop.durationMins)}
                            </span>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-3 py-3.5 align-top">
                            {stopWinUsage && stopWinUsage.totalMins > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setUsageModal({
                                    userName: selectedSummary.user.display_name,
                                    dateLabel,
                                    contextLabel: `${addr?.placeName || 'Location'} (${arriveTime} → ${departTime})`,
                                    totalMins: stopWinUsage.totalMins,
                                    appBreakdown: stopWinUsage.apps
                                  })
                                }
                                className="inline-flex flex-col items-start rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-left transition hover:bg-violet-100 cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1 font-black text-violet-900">
                                  <Activity className="h-3 w-3 text-violet-600" />
                                  {formatMins(stopWinUsage.totalMins)}
                                </span>
                                <span className="text-[10px] font-semibold text-violet-700 underline decoration-dotted">
                                  {Object.keys(stopWinUsage.apps).length} app(s) •{' '}
                                  {stopWinUsage.isExactWindow ? 'Exact' : 'Est.'}
                                </span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-stone-400">0m / No use</span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3 py-3.5 align-top text-[11px] text-stone-600">
                            {stop.batteryPct >= 0 && (
                              <span className="inline-flex items-center gap-1 font-bold text-stone-800">
                                <Battery className="h-3.5 w-3.5 text-emerald-600" />
                                {stop.batteryPct}%
                              </span>
                            )}
                            <p className="text-[10px] text-stone-500">{stop.pointsCount} GPS ping(s)</p>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewStopId((prev) => (prev === stop.id ? null : stop.id))
                                }
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                              >
                                Preview
                              </button>
                              <a
                                href={`https://www.google.com/maps?q=${stop.lat},${stop.lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#075E54] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#064C44]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Maps
                              </a>
                            </div>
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
      )}
      {/* Mobile Usage & Per-App Breakdown Modal */}
      {usageModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-xs"
          onClick={() => setUsageModal(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-violet-700 to-indigo-700 px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-violet-200">
                  Mobile App Usage Breakdown
                </p>
                <h4 className="mt-0.5 truncate text-base font-black">{usageModal.userName}</h4>
                <p className="truncate text-[11px] text-violet-100">
                  {usageModal.contextLabel} • {usageModal.dateLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUsageModal(null)}
                className="rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="mb-4 flex items-center justify-between rounded-2xl border border-violet-100 bg-violet-50/70 px-4 py-3">
                <span className="text-xs font-bold text-violet-900">Total Mobile Screen Time</span>
                <span className="text-lg font-black text-violet-950">
                  {formatMins(usageModal.totalMins)}
                </span>
              </div>

              <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {Object.entries(usageModal.appBreakdown).length === 0 ? (
                  <p className="py-6 text-center text-xs text-stone-500">
                    No individual app breakdown recorded for this date yet.
                  </p>
                ) : (
                  Object.entries(usageModal.appBreakdown)
                    .sort((a, b) => b[1] - a[1])
                    .map(([appName, mins]) => {
                      const totalBase = Math.max(1, usageModal.totalMins);
                      const pct = Math.min(100, Math.max(3, Math.round((mins / totalBase) * 100)));
                      return (
                        <div key={appName} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-stone-900">{appName}</span>
                            <span className="font-black text-stone-800">
                              {formatMins(mins)}{' '}
                              <span className="font-semibold text-stone-400">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                            <div
                              className={`h-full rounded-full ${appBarColor(appName)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                )}
              </div>

              <p className="mt-4 text-[10px] leading-relaxed text-stone-500">
                Note: Android Usage Access reports total per-app screen time for the date ({usageModal.dateLabel}).
              </p>

              <div className="mt-4 flex justify-end gap-2">
                <Link
                  href="/admin/messenger/social-report"
                  className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-900 hover:bg-violet-100"
                >
                  Full Social Report →
                </Link>
                <button
                  type="button"
                  onClick={() => setUsageModal(null)}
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
