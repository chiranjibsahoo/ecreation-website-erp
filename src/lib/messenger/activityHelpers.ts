export interface AppTimingInfo {
  /** Minute of day (0..1439) when app was first opened */
  openMin: number;
  /** Minute of day (0..1439) when app was last closed / active */
  closeMin: number;
}

export interface LiveAppEntry {
  name: string;
  sinceMin: number | null;
  endMin: number | null;
  elapsedMins: number;
  isForeground: boolean;
  seenEpochMin: number;
}

export interface ParsedDailyUsage {
  /** Real per-app totals for the day (excludes __hHH|, __live|, __fo|, __lc| metadata keys) */
  apps: Record<string, number>;
  /** Exact hour-by-hour per-app minutes (0..23 -> { AppName: mins }) from Android UsageEvents */
  hourly: Record<number, Record<string, number>>;
  hasHourlyData: boolean;
  /** Most recent foreground app reported by the device (if available) */
  currentApp: string | null;
  /** Minute of day (0..1439) when currentApp session started */
  currentAppSinceMin: number | null;
  /** Minutes elapsed in the currently open app session */
  currentAppElapsedMins: number;
  /** All currently open / live apps right now (strictly active on screen) */
  liveApps: LiveAppEntry[];
  /** True when the device explicitly reported an exact liveApps snapshot (including empty = 0 open!) */
  liveExplicitlyTracked: boolean;
  /** Count of distinct apps active right now */
  recentAppsCount: number;
  /** Per-app Open Time & Close Time (minute of day 0..1439) */
  timings: Record<string, AppTimingInfo>;
  /** True when Android device reported Usage Access permission is currently OFF */
  usageAccessMissing?: boolean;
}

export interface WindowUsageResult {
  totalMins: number;
  apps: Record<string, number>;
  isExactWindow: boolean;
}

const HOURLY_KEY_RE = /^__h(\d{2})\|(.+)$/;
const LIVE_KEY_RE = /^__live\|(.+)$/;
const LIVE_SINCE_KEY_RE = /^__live_since\|(.+)$/;
const LIVE_END_KEY_RE = /^__live_end\|(.+)$/;
const LIVE_ELAPSED_KEY_RE = /^__live_elapsed\|(.+)$/;
const LIVE_FG_KEY_RE = /^__live_fg\|(.+)$/;
const FIRST_OPEN_KEY_RE = /^__fo\|(.+)$/;
const LAST_CLOSE_KEY_RE = /^__lc\|(.+)$/;

export function formatMinuteOfDay(minOfDay: number | undefined | null): string {
  if (minOfDay === undefined || minOfDay === null || minOfDay < 0 || minOfDay > 1439) return '—';
  const h24 = Math.floor(minOfDay / 60);
  const m = minOfDay % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

/**
 * Splits a raw `app_breakdown` JSONB map into:
 * - `apps`: real per-app daily totals (never including internal `__*` keys)
 * - `hourly`: hour-by-hour per-app breakdown (0..23) captured via Android UsageEvents
 * - `currentApp`: exact app currently in foreground (from `__live|<AppName>`)
 * - `timings`: exact Open Time (`__fo|`) and Close Time (`__lc|`) per app
 */
export function parseAppBreakdown(raw?: Record<string, number> | null): ParsedDailyUsage {
  const apps: Record<string, number> = {};
  const hourly: Record<number, Record<string, number>> = {};
  const timings: Record<string, AppTimingInfo> = {};
  let hasHourlyData = false;
  let currentApp: string | null = null;
  let currentAppTs = -1;
  let recentAppsCount = 0;
  const liveSeenMap: Record<string, number> = {};
  const liveSinceMap: Record<string, number> = {};
  const liveEndMap: Record<string, number> = {};
  const liveElapsedMap: Record<string, number> = {};
  const liveFgSet = new Set<string>();
  const liveExplicitlyTracked = Boolean(raw && typeof raw === 'object' && Number(raw['__live_known']) === 1);
  const usageAccessMissing = Boolean(raw && typeof raw === 'object' && Number(raw['__perm_missing']) === 1);

  if (!raw || typeof raw !== 'object') {
    return {
      apps,
      hourly,
      hasHourlyData,
      currentApp,
      currentAppSinceMin: null,
      currentAppElapsedMins: 0,
      liveApps: [],
      liveExplicitlyTracked: false,
      recentAppsCount: 0,
      timings,
      usageAccessMissing: false
    };
  }

  for (const [key, val] of Object.entries(raw)) {
    if (key === '__recent_count') {
      recentAppsCount = Math.max(0, Math.round(Number(val) || 0));
      continue;
    }

    const lsMatch = LIVE_SINCE_KEY_RE.exec(key);
    if (lsMatch) {
      const mVal = Math.round(Number(val));
      if (lsMatch[1].trim() && mVal >= 0 && mVal <= 1439) {
        liveSinceMap[lsMatch[1].trim()] = mVal;
      }
      continue;
    }

    const lendMatch = LIVE_END_KEY_RE.exec(key);
    if (lendMatch) {
      const mVal = Math.round(Number(val));
      if (lendMatch[1].trim() && mVal >= 0 && mVal <= 1439) {
        liveEndMap[lendMatch[1].trim()] = mVal;
      }
      continue;
    }

    const leMatch = LIVE_ELAPSED_KEY_RE.exec(key);
    if (leMatch) {
      const eVal = Math.max(0, Math.round(Number(val) || 0));
      if (leMatch[1].trim()) liveElapsedMap[leMatch[1].trim()] = eVal;
      continue;
    }

    const fgMatch = LIVE_FG_KEY_RE.exec(key);
    if (fgMatch) {
      if (fgMatch[1].trim() && Number(val) === 1) liveFgSet.add(fgMatch[1].trim());
      continue;
    }

    const liveMatch = LIVE_KEY_RE.exec(key);
    if (liveMatch) {
      const ts = Number(val) || 0;
      const appName = liveMatch[1].trim();
      if (appName) {
        liveSeenMap[appName] = ts;
        if (ts >= currentAppTs) {
          currentAppTs = ts;
          currentApp = appName;
        }
      }
      continue;
    }

    const foMatch = FIRST_OPEN_KEY_RE.exec(key);
    if (foMatch) {
      const appName = foMatch[1].trim();
      const minVal = Math.round(Number(val));
      if (appName && minVal >= 0 && minVal <= 1439) {
        if (!timings[appName]) timings[appName] = { openMin: minVal, closeMin: minVal };
        else timings[appName].openMin = minVal;
      }
      continue;
    }

    const lcMatch = LAST_CLOSE_KEY_RE.exec(key);
    if (lcMatch) {
      const appName = lcMatch[1].trim();
      const minVal = Math.round(Number(val));
      if (appName && minVal >= 0 && minVal <= 1439) {
        if (!timings[appName]) timings[appName] = { openMin: minVal, closeMin: minVal };
        else timings[appName].closeMin = minVal;
      }
      continue;
    }

    const mins = Math.max(0, Math.round(Number(val) || 0));
    if (mins <= 0) continue;

    const match = HOURLY_KEY_RE.exec(key);
    if (match) {
      const hr = Number(match[1]);
      const appName = match[2].trim();
      if (hr >= 0 && hr <= 23 && appName) {
        hasHourlyData = true;
        if (!hourly[hr]) hourly[hr] = {};
        hourly[hr][appName] = (hourly[hr][appName] || 0) + mins;
      }
    } else {
      const cleanName = key.trim();
      if (!cleanName || cleanName.startsWith('__')) continue;
      const displayName =
        cleanName.toLowerCase() === 'other apps' || cleanName.toLowerCase() === 'other app'
          ? 'Other Apps (Old APK — Update v1.5)'
          : cleanName;
      apps[displayName] = (apps[displayName] || 0) + mins;
    }
  }

  // Fallback timings from hourly buckets if exact __fo/__lc wasn't sent yet
  if (hasHourlyData) {
    for (const [hrStr, bucket] of Object.entries(hourly)) {
      const hr = Number(hrStr);
      for (const [appName, hrMins] of Object.entries(bucket)) {
        if (!timings[appName]) {
          timings[appName] = {
            openMin: hr * 60,
            closeMin: Math.min(1439, hr * 60 + Math.min(59, hrMins))
          };
        }
      }
    }
  }

  for (const fgName of liveFgSet) {
    currentApp = fgName;
  }

  const maxSeenEpoch = Math.max(0, ...Object.values(liveSeenMap));
  const liveApps: LiveAppEntry[] = Object.entries(liveSeenMap)
    .filter(([, seen]) => maxSeenEpoch === 0 || seen >= maxSeenEpoch - 10)
    .map(([name, seenEpochMin]) => ({
      name,
      sinceMin:
        typeof liveSinceMap[name] === 'number'
          ? liveSinceMap[name]
          : timings[name]?.openMin ?? null,
      endMin:
        typeof liveEndMap[name] === 'number'
          ? liveEndMap[name]
          : timings[name]?.closeMin ?? null,
      elapsedMins:
        typeof liveElapsedMap[name] === 'number' && liveElapsedMap[name] > 0
          ? liveElapsedMap[name]
          : 1,
      isForeground: liveFgSet.size > 0 ? liveFgSet.has(name) : name === currentApp,
      seenEpochMin
    }))
    .sort(
      (a, b) =>
        Number(b.isForeground) - Number(a.isForeground) ||
        b.seenEpochMin - a.seenEpochMin ||
        (apps[b.name] || 0) - (apps[a.name] || 0)
    );

  const currentAppSinceMin =
    currentApp && typeof liveSinceMap[currentApp] === 'number'
      ? liveSinceMap[currentApp]
      : currentApp && timings[currentApp]
      ? timings[currentApp].openMin
      : null;
  const currentAppElapsedMins =
    currentApp && typeof liveElapsedMap[currentApp] === 'number'
      ? liveElapsedMap[currentApp]
      : 0;

  return {
    apps,
    hourly,
    hasHourlyData,
    currentApp,
    currentAppSinceMin,
    currentAppElapsedMins,
    liveApps,
    liveExplicitlyTracked,
    recentAppsCount: liveExplicitlyTracked
      ? liveApps.length
      : Math.max(liveApps.length, recentAppsCount, Object.keys(apps).length > 0 ? 1 : 0),
    timings,
    usageAccessMissing
  };
}

/**
 * Computes mobile app usage specifically for a location stop's time window (`startIso` -> `endIso`).
 * - When Android APK v1.4+ hourly `UsageEvents` data is present: sums the exact apps used
 *   during the hours overlapped by `[startIso, endIso]`, weighted by exact minute overlap!
 * - When only legacy daily totals exist (pre-v1.4 APK): distributes proportionally to the
 *   window's share of the day's tracked time (never duplicating the same full-day total on every row).
 */
export function getUsageForTimeWindow(
  rawBreakdown: Record<string, number> | undefined | null,
  dailyTotalMinutes: number,
  startIso: string,
  endIso: string,
  windowDurationMins: number,
  dayTotalWindowMins: number
): WindowUsageResult {
  const parsed = parseAppBreakdown(rawBreakdown);

  // 1. Exact hour-by-hour matching using Android UsageEvents
  if (parsed.hasHourlyData) {
    const startDate = new Date(startIso);
    const endDate = new Date(endIso);
    const startMs = startDate.getTime();
    const endMs = Math.max(endDate.getTime(), startMs + 60_000);

    const startHour = startDate.getHours();
    const endHour = endDate.getHours();
    const windowApps: Record<string, number> = {};

    for (let hr = startHour; hr <= endHour; hr++) {
      const hrBucket = parsed.hourly[hr];
      if (!hrBucket) continue;

      // Compute exact fraction of this hour (0..1) covered by [startMs, endMs]
      const hrStart = new Date(startDate);
      hrStart.setHours(hr, 0, 0, 0);
      const hrStartMs = hrStart.getTime();
      const hrEndMs = hrStartMs + 3600_000;

      const overlapMs = Math.max(0, Math.min(endMs, hrEndMs) - Math.max(startMs, hrStartMs));
      const fraction = Math.min(1, Math.max(0.05, overlapMs / 3600_000));

      for (const [appName, hrMins] of Object.entries(hrBucket)) {
        const allocated = Math.max(1, Math.round(hrMins * fraction));
        windowApps[appName] = (windowApps[appName] || 0) + allocated;
      }
    }

    const totalMins = Math.min(
      Math.max(1, windowDurationMins),
      Object.values(windowApps).reduce((a, b) => a + b, 0)
    );
    return { totalMins, apps: windowApps, isExactWindow: true };
  }

  // 2. Legacy daily-only fallback: proportional share capped by this stop's actual stay duration
  //    so two different locations never show the exact same full-day total.
  const baseTotal = Math.max(
    dailyTotalMinutes || 0,
    Object.values(parsed.apps).reduce((a, b) => a + b, 0)
  );
  if (baseTotal <= 0 || windowDurationMins <= 0) {
    return { totalMins: 0, apps: {}, isExactWindow: false };
  }

  const shareRatio =
    dayTotalWindowMins > 0
      ? Math.min(1, Math.max(0.01, windowDurationMins / dayTotalWindowMins))
      : 1;
  const targetMins = Math.min(windowDurationMins, Math.max(1, Math.round(baseTotal * shareRatio)));

  const scaledApps: Record<string, number> = {};
  const entries = Object.entries(parsed.apps).sort((a, b) => b[1] - a[1]);
  let remaining = targetMins;
  for (const [appName, appMins] of entries) {
    if (remaining <= 0) break;
    const portion = Math.round((appMins / baseTotal) * targetMins);
    if (portion > 0) {
      scaledApps[appName] = Math.min(remaining, portion);
      remaining -= scaledApps[appName];
    }
  }
  // If rounding left everything 0 for a short stop, attribute to the top app used that day
  if (Object.keys(scaledApps).length === 0 && entries.length > 0 && targetMins > 0) {
    scaledApps[entries[0][0]] = targetMins;
  }

  return { totalMins: targetMins, apps: scaledApps, isExactWindow: false };
}
