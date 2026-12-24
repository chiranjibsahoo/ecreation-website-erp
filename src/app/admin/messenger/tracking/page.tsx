'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Battery,
  BellRing,
  Calendar,
  Clock,
  ExternalLink,
  Info,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Route,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X
} from 'lucide-react';
import { MessengerSubNav } from '@/components/admin/MessengerSubNav';
import { LiveRouteTrailMap } from '@/components/admin/LiveRouteTrailMap';
import { parseAppBreakdown } from '@/lib/messenger/activityHelpers';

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

interface StopStay {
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

/**
 * Clusters chronological GPS points within 60m into meaningful Stops showing exact dwell time
 * ("kahan pe kitna der ruka hai").
 */
function buildStopTimeline(logsDesc: GpsLog[]): StopStay[] {
  if (!logsDesc || logsDesc.length === 0) return [];
  const asc = [...logsDesc].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const stops: StopStay[] = [];

  for (const pt of asc) {
    const last = stops[stops.length - 1];
    if (last && distanceMeters(last.lat, last.lng, pt.lat, pt.lng) <= 60) {
      last.departedAt = pt.recorded_at;
      last.pointsCount += 1;
      last.batteryPct = pt.battery_pct >= 0 ? pt.battery_pct : last.batteryPct;
      last.durationMins = Math.max(
        1,
        Math.round((Date.parse(last.departedAt) - Date.parse(last.arrivedAt)) / 60000)
      );
    } else {
      stops.push({
        id: pt.id,
        lat: pt.lat,
        lng: pt.lng,
        arrivedAt: pt.recorded_at,
        departedAt: pt.recorded_at,
        durationMins: 0,
        pointsCount: 1,
        batteryPct: pt.battery_pct,
        accuracy: pt.accuracy,
        isCurrent: false
      });
    }
  }

  if (stops.length > 0) {
    stops[stops.length - 1].isCurrent = true;
  }
  return stops.reverse(); // Newest / Current stop first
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
  if (n.includes('game') || n.includes('bgmi') || n.includes('free fire') || n.includes('roblox')) return 'bg-purple-600';
  return 'bg-stone-600';
}

interface AppGuidanceProfile {
  category: string;
  typicalContent: string[];
  parentalRisks: string[];
  guidanceTips: string[];
}

function getAppGuidanceProfile(appName: string): AppGuidanceProfile {
  const n = appName.toLowerCase();
  if (n.includes('instagram')) {
    return {
      category: 'Short-Form Video & Social Feed',
      typicalContent: [
        'Reels (15–60s endless short videos & trending audio)',
        'Explore feed (algorithm-driven lifestyle, memes, influencers)',
        'Stories & Direct Messages (DMs / disappearing chats)'
      ],
      parentalRisks: [
        'Endless Reels scrolling reduces attention span & study focus',
        'Unfiltered Explore recommendations or unknown DM requests',
        'Late-night screen usage & social comparison pressure'
      ],
      guidanceTips: [
        'Enable Instagram Family Center (Supervision) to set daily time limits & Quiet Mode',
        'Turn on "Sensitive Content Control → Less" and set account to Private',
        'Talk openly with your child about favorite creators they follow'
      ]
    };
  }
  if (n.includes('youtube')) {
    return {
      category: 'Long & Short-Form Video Platform',
      typicalContent: [
        'YouTube Shorts (rapid vertical video loops)',
        'Gaming streams, vlogs, comedy sketches & music videos',
        'Educational tutorials, exam prep & DIY videos'
      ],
      parentalRisks: [
        'Autoplay & Shorts loops can turn a 10-minute break into 2+ hours',
        'Mature or clickbait recommendations on unsupervised accounts'
      ],
      guidanceTips: [
        'Turn on YouTube Restricted Mode or Google Family Link Supervised Account',
        'Disable Autoplay and set a "Remind me to take a break" timer every 30 mins',
        'Review Watch History together and encourage educational channels'
      ]
    };
  }
  if (n.includes('facebook')) {
    return {
      category: 'Social Networking & Reels',
      typicalContent: [
        'Facebook Reels, public groups, pages & viral video feeds',
        'Newsfeed posts, Marketplace & Messenger chats'
      ],
      parentalRisks: [
        'Exposure to unverified news, public groups & stranger friend requests',
        'High time spent on autoplay video tabs'
      ],
      guidanceTips: [
        'Lock profile privacy so only real-life friends can view or message',
        'Set a daily app timer via Android Digital Wellbeing'
      ]
    };
  }
  if (n.includes('whatsapp') || n.includes('telegram') || n.includes('snapchat')) {
    return {
      category: 'Messaging, Stories & Group Chats',
      typicalContent: [
        '1-on-1 & school/friend group chats, voice notes & shared media',
        'Status / Streaks & public Channels / Spotlight feeds'
      ],
      parentalRisks: [
        'Distracting group chat notifications during study or bedtime',
        'Unknown group invites or disappearing messages (Snapchat)'
      ],
      guidanceTips: [
        'Restrict "Who can add me to groups" to My Contacts Only',
        'Keep phone outside the bedroom after 10 PM'
      ]
    };
  }
  if (n.includes('chrome') || n.includes('browser')) {
    return {
      category: 'Web Browser & Search',
      typicalContent: [
        'Google Search, web articles, online study portals & web videos/games'
      ],
      parentalRisks: [
        'Unfiltered web search results or distracting web games/videos'
      ],
      guidanceTips: [
        'Turn on Google SafeSearch (Filter Explicit Results) & Family Link web filters'
      ]
    };
  }
  if (n.includes('game') || n.includes('bgmi') || n.includes('free fire') || n.includes('roblox')) {
    return {
      category: 'Online Gaming & Voice Chat',
      typicalContent: [
        'Multiplayer matches, in-game voice/text chat & virtual items'
      ],
      parentalRisks: [
        'High addictive loop, stranger voice chat & accidental in-app purchases'
      ],
      guidanceTips: [
        'Set fixed daily gaming hours after homework & require password for Play Store purchases',
        'Disable voice chat with strangers in game privacy settings'
      ]
    };
  }
  return {
    category: 'General & Utility / Other Mobile Apps',
    typicalContent: [
      'Combination of installed utility, entertainment, shopping, music, gallery or third-party apps'
    ],
    parentalRisks: [
      'Hidden time spent across multiple smaller entertainment or gaming apps'
    ],
    guidanceTips: [
      'Install the latest SecureComm APK so every individual app name appears separately instead of under "Other Apps"',
      'Check Android Digital Wellbeing on the device for per-app daily timers'
    ]
  };
}

export default function AdminMessengerTrackingPage() {
  const [users, setUsers] = useState<TrackedUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [gpsLogs, setGpsLogs] = useState<GpsLog[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [mapLayer, setMapLayer] = useState<'route' | 'm' | 'h'>('route');
  const [mapZoom, setMapZoom] = useState<16 | 18 | 19>(18);
  const [mapNonce, setMapNonce] = useState(0);
  const [placeCardExpanded, setPlaceCardExpanded] = useState(false);
  const [addressMap, setAddressMap] = useState<
    Record<string, { placeName: string; placeCategory?: string; fullAddress: string; nearbyPlaces?: string[] }>
  >({});
  const [dailyActivities, setDailyActivities] = useState<DailyActivity[]>([]);
  const [selectedAppPopup, setSelectedAppPopup] = useState<{
    appName: string;
    minutes: number;
    totalMinutes: number;
    date: string;
  } | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [liveAutoRefresh, setLiveAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [ringingAlert, setRingingAlert] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
      const logs = (data.gpsLogs || []) as GpsLog[];
      setGpsLogs(logs);
      if (logs.length === 0) {
        setSelectedStopId(null);
      }
      setDailyActivities(data.dailyActivities || []);
      setStorageWarning(data.storageHealth?.warning || null);
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRingGpsAlert = useCallback(async () => {
    if (!selectedUserId || ringingAlert) return;
    setRingingAlert(true);
    setAlertFeedback(null);
    try {
      const res = await fetch('/api/messenger/telemetry', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'gps_alert', userId: selectedUserId })
      });
      const data = await res.json();
      if (!res.ok) {
        setAlertFeedback({ type: 'err', text: data.error || 'Could not send GPS Alert Ring.' });
        return;
      }
      const statusHint = data.deviceOnline
        ? 'Device is online — ringtone is playing now & fresh GPS will update in ~5s!'
        : data.pushSent > 0
        ? 'Lock-screen GPS Alert push sent! Phone will ring & update GPS as soon as opened.'
        : 'GPS Alert queued! Phone will ring & update GPS immediately when SecureComm opens.';
      setAlertFeedback({
        type: 'ok',
        text: `GPS Alert Ring sent to ${data.targetName}. ${statusHint}`
      });
      // Automatically pull fresh telemetry after 6s to show the newly captured live GPS point
      setTimeout(() => {
        setSelectedStopId(null);
        loadTelemetry(selectedUserId, dateFilter);
      }, 6000);
    } catch {
      setAlertFeedback({ type: 'err', text: 'Network error while sending GPS Alert Ring.' });
    } finally {
      setRingingAlert(false);
    }
  }, [selectedUserId, ringingAlert, dateFilter, loadTelemetry]);

  useEffect(() => {
    const todayLocal = new Date(Date.now() + 19800_000).toISOString().slice(0, 10);
    setDateFilter(todayLocal);
    loadTelemetry('', todayLocal);
  }, [loadTelemetry]);

  // Low-bandwidth live auto-refresh every 10s when enabled & tab is visible + instant wake sync
  useEffect(() => {
    if (!liveAutoRefresh || !selectedUserId) return;
    const syncNow = () => {
      if (document.visibilityState === 'visible') {
        loadTelemetry(selectedUserId, dateFilter);
      }
    };
    const t = setInterval(syncNow, 10000);
    document.addEventListener('visibilitychange', syncNow);
    window.addEventListener('focus', syncNow);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', syncNow);
      window.removeEventListener('focus', syncNow);
    };
  }, [liveAutoRefresh, selectedUserId, dateFilter, loadTelemetry]);

  const selectedUser = users.find((u) => u.id === selectedUserId) || null;
  const latestGps = gpsLogs[0] || null;
  const stopTimeline = useMemo(() => buildStopTimeline(gpsLogs), [gpsLogs]);
  const latestStop = stopTimeline[0] || null;

  const focusedStop = selectedStopId
    ? stopTimeline.find((s) => s.id === selectedStopId) || null
    : null;

  const activePin = focusedStop
    ? {
        lat: focusedStop.lat,
        lng: focusedStop.lng,
        label: focusedStop.isCurrent ? 'Current Live Location' : 'Selected Stop',
        durationMins: focusedStop.durationMins,
        arrivedAt: focusedStop.arrivedAt,
        departedAt: focusedStop.departedAt,
        batteryPct: focusedStop.batteryPct,
        isCurrent: focusedStop.isCurrent
      }
    : latestStop
    ? {
        lat: latestStop.lat,
        lng: latestStop.lng,
        label: 'Current Live Location',
        durationMins: latestStop.durationMins,
        arrivedAt: latestStop.arrivedAt,
        departedAt: latestStop.departedAt,
        batteryPct: latestStop.batteryPct,
        isCurrent: true
      }
    : latestGps
    ? {
        lat: latestGps.lat,
        lng: latestGps.lng,
        label: 'Current Live Location',
        durationMins: 0,
        arrivedAt: latestGps.recorded_at,
        departedAt: latestGps.recorded_at,
        batteryPct: latestGps.battery_pct,
        isCurrent: true
      }
    : null;

  const todaySummary = dailyActivities[0] || null;

  // Fetch exact reverse-geocoded street address for active pin + top stops (cached, low-bandwidth)
  useEffect(() => {
    const coordsToResolve: { key: string; lat: number; lng: number; withNearby: boolean }[] = [];
    const seen = new Set<string>();

    const enqueue = (lat: number, lng: number, withNearby = false) => {
      const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (seen.has(key)) return;
      const existing = addressMap[key];
      if (existing && (!withNearby || existing.nearbyPlaces !== undefined)) return;
      seen.add(key);
      coordsToResolve.push({ key, lat, lng, withNearby });
    };

    if (activePin) enqueue(activePin.lat, activePin.lng, true);
    for (const s of stopTimeline.slice(0, 6)) {
      enqueue(s.lat, s.lng, false);
    }

    if (coordsToResolve.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const item of coordsToResolve) {
        if (cancelled) break;
        try {
          const res = await fetch(
            `/api/messenger/geocode?lat=${encodeURIComponent(item.lat)}&lng=${encodeURIComponent(
              item.lng
            )}${item.withNearby ? '&nearby=1' : ''}`
          );
          if (!res.ok) continue;
          const data = (await res.json()) as {
            placeName?: string;
            placeCategory?: string;
            fullAddress?: string;
            nearbyPlaces?: string[];
          };
          if (!cancelled && data.fullAddress) {
            setAddressMap((prev) => ({
              ...prev,
              [item.key]: {
                placeName: data.placeName || data.fullAddress || '',
                placeCategory: data.placeCategory ?? prev[item.key]?.placeCategory,
                fullAddress: data.fullAddress || '',
                nearbyPlaces: data.nearbyPlaces ?? prev[item.key]?.nearbyPlaces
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
  }, [activePin, stopTimeline, addressMap]);

  const activeAddressKey = activePin ? `${activePin.lat.toFixed(4)},${activePin.lng.toFixed(4)}` : '';
  const activeAddress = activeAddressKey ? addressMap[activeAddressKey] : undefined;

  // Coordinate-locked Google Maps Embed: pin stays fixed on the exact building/coordinate on zoom & pan,
  // and clearly displays surrounding buildings, coaching centers, shops, roads & landmarks.
  const googleMapEmbedUrl = activePin
    ? `https://maps.google.com/maps?q=${activePin.lat},${activePin.lng}&z=${mapZoom}&t=${mapLayer === 'h' ? 'h' : 'm'}&output=embed`
    : '';

  // Build Google Maps multi-stop route URL (up to 8 stops)
  const fullRouteUrl = useMemo(() => {
    if (stopTimeline.length < 2) return '';
    const ordered = [...stopTimeline].reverse().slice(-8);
    const origin = `${ordered[0].lat},${ordered[0].lng}`;
    const dest = `${ordered[ordered.length - 1].lat},${ordered[ordered.length - 1].lng}`;
    const waypoints = ordered
      .slice(1, -1)
      .map((s) => `${s.lat},${s.lng}`)
      .join('|');
    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}${
      waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''
    }`;
  }, [stopTimeline]);

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
      <MessengerSubNav version="1.7.7" />

      {storageWarning && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <p className="font-black">Supabase Cloud DB Required for Permanent History</p>
              <p className="mt-0.5 break-words text-amber-900/90">{storageWarning}</p>
            </div>
          </div>
          <Link
            href="/admin/messenger/users"
            className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-center text-xs font-bold text-white hover:bg-amber-700"
          >
            Copy 1-Time SQL →
          </Link>
        </div>
      )}

      {/* Responsive Device Selector, Date Filter & Live Controls */}
      <div className="mb-5 space-y-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs sm:mb-6 sm:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Select Approved Device
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                setSelectedStopId(null);
                setAlertFeedback(null);
                loadTelemetry(e.target.value, dateFilter);
              }}
              className="w-full min-w-0 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs font-bold text-stone-900 outline-none focus:border-emerald-600"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name} ({u.login_id}){' '}
                  {u.gps_tracking_enabled || u.activity_tracking_enabled ? '✓ Active' : '(Off)'}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Movement Date
            </label>
            <div className="flex w-full min-w-0 items-center gap-1.5">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setSelectedStopId(null);
                  loadTelemetry(selectedUserId, e.target.value);
                }}
                className="w-full min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 outline-none focus:border-emerald-600"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('');
                    setSelectedStopId(null);
                    loadTelemetry(selectedUserId, '');
                  }}
                  className="shrink-0 rounded-xl bg-stone-100 px-3 py-2 text-[11px] font-bold text-stone-600 hover:bg-stone-200"
                >
                  All
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
          <button
            type="button"
            disabled={!selectedUserId || ringingAlert}
            onClick={handleRingGpsAlert}
            title="Play loud GPS Alert ringtone on user's mobile & request instant live location"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-[11px] font-black text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50 sm:px-3.5 sm:text-xs cursor-pointer"
          >
            <BellRing className={`h-3.5 w-3.5 shrink-0 ${ringingAlert ? 'animate-bounce' : ''}`} />
            <span className="truncate">{ringingAlert ? 'Ringing...' : 'Ring GPS Alert'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLiveAutoRefresh((v) => !v)}
            className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition sm:px-3 sm:text-xs cursor-pointer ${
              liveAutoRefresh
                ? 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300'
                : 'bg-stone-100 text-stone-600'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 shrink-0 ${liveAutoRefresh ? 'animate-pulse text-emerald-600' : ''}`} />
            <span className="truncate">{liveAutoRefresh ? (lastSyncedAt ? `Live 10s • Synced ${lastSyncedAt}` : 'Live 10s') : 'Paused'}</span>
          </button>

          <Link
            href="/admin/messenger/users"
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-[11px] font-bold text-stone-700 hover:bg-emerald-50 sm:px-3 sm:text-xs"
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Approvals</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              setSelectedStopId(null);
              loadTelemetry(selectedUserId, dateFilter);
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#075E54] px-2.5 py-2 text-[11px] font-bold text-white hover:bg-[#064C44] sm:px-3.5 sm:text-xs cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span className="truncate">Refresh Live</span>
          </button>
        </div>

        {alertFeedback && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              alertFeedback.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-2">
              <BellRing className="h-4 w-4 shrink-0" />
              {alertFeedback.text}
            </span>
            <button
              type="button"
              onClick={() => setAlertFeedback(null)}
              className="rounded-md p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Registration Badges */}
      {selectedUser && (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-[11px] sm:mb-6 sm:text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
              selectedUser.gps_tracking_enabled
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-stone-200 text-stone-600'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            GPS: {selectedUser.gps_tracking_enabled ? 'ACTIVE' : 'OFF'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
              selectedUser.activity_tracking_enabled
                ? 'bg-violet-100 text-violet-800'
                : 'bg-stone-200 text-stone-600'
            }`}
          >
            <Activity className="h-3.5 w-3.5 shrink-0" />
            Social: {selectedUser.activity_tracking_enabled ? 'ACTIVE' : 'OFF'}
          </span>
          {selectedUser.last_seen_at && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-3 py-1 font-bold text-stone-700">
              <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Last Seen:{' '}
              {new Date(selectedUser.last_seen_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
          )}
          {fullRouteUrl && (
            <a
              href={fullRouteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-stone-950 px-3.5 py-2 text-xs font-bold text-amber-400 hover:bg-stone-800 sm:ml-auto sm:w-auto sm:rounded-full sm:py-1"
            >
              <Route className="h-3.5 w-3.5 shrink-0" /> Full Movement Route on Google Maps
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
        {/* LEFT COLUMN: LIVE MAP + STOP / DWELL DURATION TIMELINE */}
        <div className="min-w-0 space-y-4 overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex min-w-0 items-center gap-2 text-sm font-black text-stone-950">
              <Navigation className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">Live Map &amp; Stay Duration</span>
            </h2>
            <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-bold text-stone-600">
              {stopTimeline.length} stop(s) • {gpsLogs.length} ping(s)
            </span>
          </div>

          {activePin && latestGps ? (
            <>
              {/* Map Layer, Zoom & Re-center Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setMapLayer('route'); setSelectedStopId(null); }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-black transition cursor-pointer ${
                      mapLayer === 'route'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                    Live Vehicle &amp; Route
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapLayer('m')}
                    className={`rounded-lg px-2.5 py-1 font-bold transition cursor-pointer ${
                      mapLayer === 'm'
                        ? 'bg-[#075E54] text-white shadow-2xs'
                        : 'bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Street + Places
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapLayer('h')}
                    className={`rounded-lg px-2.5 py-1 font-bold transition cursor-pointer ${
                      mapLayer === 'h'
                        ? 'bg-[#075E54] text-white shadow-2xs'
                        : 'bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Satellite + Labels
                  </button>
                </div>

                {mapLayer !== 'route' && (
                  <div className="flex flex-wrap items-center gap-1">
                    {([16, 18, 19] as const).map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setMapZoom(z)}
                        className={`rounded-lg px-2 py-1 font-bold transition cursor-pointer ${
                          mapZoom === z
                            ? 'bg-stone-900 text-amber-300'
                            : 'bg-white text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {z === 16 ? 'Area' : z === 18 ? 'Building' : 'Close-Up'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setMapNonce((n) => n + 1)}
                      title="Re-center map on exact live pin"
                      className="rounded-lg bg-white px-2.5 py-1 font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 cursor-pointer"
                    >
                      Re-center
                    </button>
                    {selectedStopId && (
                      <button
                        type="button"
                        onClick={() => setSelectedStopId(null)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-black text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Live Pin
                      </button>
                    )}
                  </div>
                )}
              </div>

              {mapLayer === 'route' ? (
                <LiveRouteTrailMap
                  deviceName={selectedUser?.display_name || 'Device'}
                  pointsDesc={gpsLogs}
                  stops={stopTimeline.map((st) => {
                    const key = `${st.lat.toFixed(4)},${st.lng.toFixed(4)}`;
                    const addr = addressMap[key];
                    return {
                      id: st.id,
                      lat: st.lat,
                      lng: st.lng,
                      label: addr?.placeName || `${st.lat.toFixed(4)}, ${st.lng.toFixed(4)}`,
                      durationMins: st.durationMins,
                      arrivedAt: st.arrivedAt,
                      isCurrent: st.isCurrent
                    };
                  })}
                />
              ) : (
                /* Coordinate-Locked Google Map + Floating Place Info Card (matches Google Maps Place Card UX) */
                <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-stone-900 shadow-sm">
                  <iframe
                    key={`${activePin.lat.toFixed(5)},${activePin.lng.toFixed(5)},${mapLayer},${mapZoom},${mapNonce}`}
                    title="Live Device Coordinate-Locked Google Map"
                    src={googleMapEmbedUrl}
                    className="h-80 w-full border-0 sm:h-[420px]"
                    loading="lazy"
                    allowFullScreen
                  />

                  {/* Top Floating Bar: Dark Place Info Card (Left) + Open in Maps Pill (Right) */}
                  <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-20 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPlaceCardExpanded((v) => !v)}
                      title="Tap to expand or collapse full building address"
                      className="pointer-events-auto max-w-[68%] rounded-2xl border border-white/15 bg-stone-950/90 px-3 py-2 text-left text-white shadow-xl backdrop-blur-md transition hover:bg-stone-950 cursor-pointer sm:max-w-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
                          <MapPin className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-black text-white">
                            {activeAddress?.placeName || activePin.label}
                          </p>
                          <p className="truncate text-[10px] font-semibold text-emerald-300">
                            {selectedUser?.display_name || 'Device'}
                            {activeAddress?.placeCategory ? ` • ${activeAddress.placeCategory}` : ''}
                            {' • '}
                            {activePin.isCurrent
                              ? `Staying ${formatMins(activePin.durationMins || 0)}`
                              : `Stayed ${formatMins(activePin.durationMins || 0)}`}
                          </p>
                        </div>
                      </div>
                      {placeCardExpanded && (
                        <div className="mt-2 border-t border-white/10 pt-1.5 text-[10px] leading-snug text-stone-300">
                          <p>{activeAddress?.fullAddress || `${activePin.lat.toFixed(5)}, ${activePin.lng.toFixed(5)}`}</p>
                          <p className="mt-1 font-mono text-[9px] text-amber-300">
                            {activePin.lat.toFixed(5)}, {activePin.lng.toFixed(5)}
                          </p>
                        </div>
                      )}
                    </button>

                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${activePin.lat},${activePin.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-stone-950/90 px-3 py-1.5 text-[11px] font-black text-white shadow-xl backdrop-blur-md transition hover:bg-stone-900"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Open in Maps</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Below-Map Exact Location, Device Name, Nearby Buildings & Stay Duration Summary Card */}
              <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/85 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded-md bg-[#075E54] px-2 py-0.5 text-[10px] font-black text-white">
                      {selectedUser?.display_name || 'Device'}
                    </span>
                    <span className="truncate font-black text-emerald-950">
                      {activeAddress?.placeName || activePin.label}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                    {activePin.isCurrent
                      ? `Staying Here: ${formatMins(activePin.durationMins || 0)}`
                      : `Stayed: ${formatMins(activePin.durationMins || 0)}`}
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed font-medium text-stone-800">
                  <strong>Exact Address:</strong>{' '}
                  {activeAddress?.fullAddress || 'Resolving exact street address...'}
                </p>

                {activeAddress?.nearbyPlaces && activeAddress.nearbyPlaces.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900">
                      Nearby Buildings:
                    </span>
                    {activeAddress.nearbyPlaces.map((place) => (
                      <span
                        key={place}
                        className="rounded-full border border-emerald-300/80 bg-white px-2.5 py-0.5 text-[10px] font-bold text-stone-800"
                      >
                        {place}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-900">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 shrink-0" />
                      {activePin.arrivedAt
                        ? `From ${new Date(activePin.arrivedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })} to ${new Date(
                            activePin.departedAt || activePin.arrivedAt
                          ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : `Last Ping: ${new Date(latestGps.recorded_at).toLocaleString()}`}
                    </span>
                    {(activePin.batteryPct ?? latestGps.battery_pct) >= 0 && (
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Battery className="h-3 w-3 shrink-0" /> {activePin.batteryPct ?? latestGps.battery_pct}%
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-emerald-800/80">
                      ({activePin.lat.toFixed(5)}, {activePin.lng.toFixed(5)})
                    </span>
                  </div>
                  <a
                    href={`https://www.google.com/maps?q=${activePin.lat},${activePin.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#075E54] px-3.5 py-2 text-[11px] font-bold text-white hover:bg-[#064C44] sm:w-auto sm:rounded-lg sm:py-1.5"
                  >
                    <ExternalLink className="h-3 w-3" /> Google Maps
                  </a>
                </div>
              </div>

              {/* Stop-by-Stop Dwell Duration List */}
              <div className="min-w-0">
                <h3 className="mb-2 text-xs font-black text-stone-800">
                  Location Stops &amp; Stay Duration (Tap any stop to view on map)
                </h3>
                <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
                  {stopTimeline.map((stop, idx) => {
                    const isFocused = selectedStopId
                      ? selectedStopId === stop.id
                      : idx === 0;
                    const stopKey = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
                    const stopAddr = addressMap[stopKey];
                    const arriveTime = new Date(stop.arrivedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    });
                    const departTime = new Date(stop.departedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    });
                    const dateStr = new Date(stop.arrivedAt).toLocaleDateString();

                    return (
                      <div
                        key={stop.id}
                        onClick={() => {
                          setSelectedStopId(stop.isCurrent ? null : stop.id);
                          setMapNonce((n) => n + 1);
                        }}
                        className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                          isFocused
                            ? 'border-emerald-500 bg-emerald-50/70 shadow-2xs'
                            : 'border-stone-200 bg-stone-50/60 hover:bg-emerald-50/30'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white ${
                                stop.isCurrent ? 'bg-emerald-600' : 'bg-stone-700'
                              }`}
                            >
                              {stop.isCurrent ? '●' : stopTimeline.length - idx}
                            </span>
                            <span className="truncate font-bold text-stone-900">
                              {stopAddr?.placeName ||
                                (stop.isCurrent ? 'Current Location' : `Stop #${stopTimeline.length - idx}`)}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                              stop.isCurrent
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {stop.isCurrent
                              ? `Here • ${formatMins(stop.durationMins)}`
                              : `Stayed ${formatMins(stop.durationMins)}`}
                          </span>
                        </div>

                        {stopAddr?.fullAddress && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-stone-700">
                            {stopAddr.fullAddress}
                          </p>
                        )}

                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600">
                          <span>
                            {dateStr} • <strong>{arriveTime}</strong> → <strong>{departTime}</strong>
                          </span>
                          <a
                            href={`https://www.google.com/maps?q=${stop.lat},${stop.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="shrink-0 font-bold text-emerald-700 hover:underline"
                          >
                            Map →
                          </a>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-stone-400">
                          {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                          {stop.batteryPct >= 0 ? ` • Battery ${stop.batteryPct}%` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-500 sm:p-8">
              {selectedUser?.gps_tracking_enabled
                ? 'No GPS pings recorded yet. Once the approved device opens SecureComm with Location allowed, live map pins and stay durations will appear here.'
                : 'Approve this device in "Mobiles & Desktops" to automatically enable GPS & Social Activity tracking.'}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: DAILY SOCIAL ACTIVITY & SCREEN VIEW TIME SUMMARY */}
        <div className="min-w-0 space-y-4 overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex min-w-0 items-center gap-2 text-sm font-black text-stone-950">
              <Activity className="h-4 w-4 shrink-0 text-violet-600" />
              <span className="truncate">Daily Social &amp; Screen Summary</span>
            </h2>
            <Link
              href="/admin/messenger/social-report"
              className="shrink-0 rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-black text-violet-800 hover:bg-violet-200"
            >
              Full Report →
            </Link>
          </div>

          {todaySummary ? (
            <>
              <div className="rounded-xl bg-violet-50/80 p-3.5 sm:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700 sm:text-[11px]">
                      Latest Summary ({todaySummary.activity_date})
                    </p>
                    <p className="mt-0.5 text-xl font-black text-violet-950 sm:text-2xl">
                      {formatMins(todaySummary.total_screen_minutes)} Screen Time
                    </p>
                  </div>
                  <span className="self-start rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-violet-800 shadow-2xs sm:self-auto">
                    {todaySummary.source === 'android_apk' ? 'Android UsageStats' : 'Web Active Time'}
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700/80">
                    Tap any app below for Content Type, Other Apps Breakdown &amp; Parental Guidance
                  </p>
                  {Object.entries(parseAppBreakdown(todaySummary.app_breakdown).apps)
                    .sort((a, b) => b[1] - a[1])
                    .map(([appName, mins]) => {
                      const pct = Math.min(
                        100,
                        Math.max(4, Math.round((mins / Math.max(1, todaySummary.total_screen_minutes)) * 100))
                      );
                      return (
                        <button
                          key={appName}
                          type="button"
                          onClick={() =>
                            setSelectedAppPopup({
                              appName,
                              minutes: mins,
                              totalMinutes: todaySummary.total_screen_minutes,
                              date: todaySummary.activity_date
                            })
                          }
                          className="block w-full min-w-0 rounded-xl bg-white/75 p-2.5 text-left transition hover:bg-white hover:shadow-xs cursor-pointer"
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold text-stone-800">
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                              <span className="truncate font-bold">{appName}</span>
                              <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">
                                Details
                              </span>
                            </span>
                            <span className="shrink-0 font-mono font-bold text-stone-700">
                              {formatMins(mins)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                            <div
                              className={`h-full rounded-full ${appBarColor(appName)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="min-w-0">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-stone-800">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                  Daily History (Supabase)
                </h3>
                <div className="max-h-64 overflow-y-auto divide-y divide-stone-100 rounded-xl border border-stone-200">
                  {dailyActivities.map((day) => {
                    const topApps = Object.entries(parseAppBreakdown(day.app_breakdown).apps)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 4);
                    return (
                      <div key={day.id} className="px-3 py-2.5 text-xs sm:px-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-stone-900">{day.activity_date}</span>
                          <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                            {formatMins(day.total_screen_minutes)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {topApps.length === 0 ? (
                            <span className="text-[11px] text-stone-400">No app breakdown recorded</span>
                          ) : (
                            topApps.map(([k, v]) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() =>
                                  setSelectedAppPopup({
                                    appName: k,
                                    minutes: v,
                                    totalMinutes: day.total_screen_minutes,
                                    date: day.activity_date
                                  })
                                }
                                className="rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-violet-100 hover:text-violet-900 cursor-pointer"
                              >
                                {k}: {formatMins(v)}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-500 sm:p-8">
              {selectedUser?.activity_tracking_enabled
                ? 'No daily screen-time summary synced yet. Once the approved Android mobile opens APK v1.3.0 and taps "Allow Usage Access" once, Instagram, YouTube, Facebook, WhatsApp & total daily screen time will sync here automatically.'
                : 'Approve this device in "Mobiles & Desktops" to automatically enable Daily Social & Screen Time tracking.'}
            </div>
          )}
        </div>
      </div>

      {/* APP CONTENT INSIGHT & PARENTAL GUIDANCE POPUP MODAL */}
      {selectedAppPopup &&
        (() => {
          const profile = getAppGuidanceProfile(selectedAppPopup.appName);
          const pct = Math.round(
            (selectedAppPopup.minutes / Math.max(1, selectedAppPopup.totalMinutes)) * 100
          );
          const healthBadge =
            selectedAppPopup.minutes >= 60
              ? { label: 'High Usage Alert', cls: 'bg-rose-100 text-rose-800' }
              : selectedAppPopup.minutes >= 30
              ? { label: 'Moderate Usage', cls: 'bg-amber-100 text-amber-900' }
              : { label: 'Healthy Usage', cls: 'bg-emerald-100 text-emerald-800' };

          const majorSocials = ['instagram', 'youtube', 'facebook', 'whatsapp', 'snapchat', 'telegram'];
          const otherIndividualApps = Object.entries(todaySummary?.app_breakdown || {})
            .filter(([name]) => !majorSocials.some((s) => name.toLowerCase().includes(s)))
            .sort((a, b) => b[1] - a[1]);

          const app7DayHistory = dailyActivities
            .slice(0, 7)
            .map((d) => ({
              date: d.activity_date,
              mins: d.app_breakdown?.[selectedAppPopup.appName] || 0
            }))
            .filter((x) => x.mins > 0);

          return (
            <div
              onClick={() => setSelectedAppPopup(null)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 p-3 backdrop-blur-xs sm:p-5"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-stone-200 bg-white shadow-2xl"
              >
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-stone-950 via-[#1C1433] to-[#075E54] px-5 py-4 text-white">
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {profile.category}
                    </span>
                    <h3 className="mt-1 truncate text-lg font-black">{selectedAppPopup.appName}</h3>
                    <p className="text-[11px] text-emerald-100/85">
                      {selectedUser?.display_name || 'Device'} • {selectedAppPopup.date}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAppPopup(null)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Modal Body */}
                <div className="space-y-4 p-5 text-xs">
                  {/* Usage Summary Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-violet-50 p-3.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                        Screen Time on {selectedAppPopup.appName}
                      </p>
                      <p className="text-xl font-black text-violet-950">
                        {formatMins(selectedAppPopup.minutes)}{' '}
                        <span className="text-xs font-bold text-violet-700">({pct}% of day)</span>
                      </p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-black ${healthBadge.cls}`}>
                      {healthBadge.label}
                    </span>
                  </div>

                  {/* If "Other Apps" clicked, list all non-social individual apps detected */}
                  {selectedAppPopup.appName.toLowerCase().includes('other') && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                      <p className="font-black text-amber-950">
                        Individual Non-Social Apps Detected on Device
                      </p>
                      {otherIndividualApps.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {otherIndividualApps.map(([name, mins]) => (
                            <span
                              key={name}
                              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800"
                            >
                              {name}: <span className="text-amber-800">{formatMins(mins)}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-[11px] text-amber-900">
                          No individual app names yet — update the phone to the latest SecureComm APK so Android automatically sends each app&apos;s exact name (e.g., Roblox, BGMI, Spotify, Chrome, Gallery) instead of grouping under &ldquo;Other Apps&rdquo;.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Typical Content Watched on this App */}
                  <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5">
                    <p className="font-black text-stone-950">
                      What Type of Content Is Typically Viewed on {selectedAppPopup.appName}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-stone-700">
                      {profile.typicalContent.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Key Risks */}
                  <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-3.5">
                    <p className="font-black text-rose-950">Key Habits &amp; Risks to Watch</p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-rose-900/90">
                      {profile.parentalRisks.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Parental Guidance Steps */}
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <p className="flex items-center gap-1.5 font-black text-emerald-950">
                      <ShieldCheck className="h-4 w-4 text-emerald-700" />
                      How to Guide Your Child Positively
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-emerald-900">
                      {profile.guidanceTips.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  {/* 7-Day Trend for this App */}
                  {app7DayHistory.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-black text-stone-800">
                        Recent Days on {selectedAppPopup.appName}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {app7DayHistory.map((h) => (
                          <span
                            key={h.date}
                            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-mono text-[10px] font-bold text-stone-700"
                          >
                            {h.date.slice(5)}: {formatMins(h.mins)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Honest Android/iOS Privacy Note */}
                  <div className="flex items-start gap-2 rounded-xl bg-stone-100 p-3 text-[10px] text-stone-600">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" />
                    <span>
                      <strong>Privacy Note:</strong> Android &amp; iOS security allows tracking exact app names &amp; daily time via UsageStats, but never exposes private in-app video titles or DMs to third-party apps. For direct content filtering inside Instagram/YouTube, pair this report with official Instagram Family Center or Google Family Link.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
