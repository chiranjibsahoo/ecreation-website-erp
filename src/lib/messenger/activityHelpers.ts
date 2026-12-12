export interface ParsedDailyUsage {
  /** Real per-app totals for the day (excludes __hHH| and __live| metadata keys) */
  apps: Record<string, number>;
  /** Exact hour-by-hour per-app minutes (0..23 -> { AppName: mins }) from Android UsageEvents */
  hourly: Record<number, Record<string, number>>;
  hasHourlyData: boolean;
  /** Most recent foreground app reported by the device (if available) */
  currentApp: string | null;
}

export interface WindowUsageResult {
  totalMins: number;
  apps: Record<string, number>;
  isExactWindow: boolean;
}

const HOURLY_KEY_RE = /^__h(\d{2})\|(.+)$/;
const LIVE_KEY_RE = /^__live\|(.+)$/;

/**
 * Splits a raw `app_breakdown` JSONB map into:
 * - `apps`: real per-app daily totals (never including internal `__hHH|` or `__live|` keys)
 * - `hourly`: hour-by-hour per-app breakdown (0..23) captured via Android UsageEvents
 * - `currentApp`: exact app currently in foreground (from `__live|<AppName>`)
 */
export function parseAppBreakdown(raw?: Record<string, number> | null): ParsedDailyUsage {
  const apps: Record<string, number> = {};
  const hourly: Record<number, Record<string, number>> = {};
  let hasHourlyData = false;
  let currentApp: string | null = null;
  let currentAppTs = -1;

  if (!raw || typeof raw !== 'object') {
    return { apps, hourly, hasHourlyData, currentApp };
  }

  for (const [key, val] of Object.entries(raw)) {
    const liveMatch = LIVE_KEY_RE.exec(key);
    if (liveMatch) {
      const ts = Number(val) || 0;
      const appName = liveMatch[1].trim();
      if (appName && ts >= currentAppTs) {
        currentAppTs = ts;
        currentApp = appName;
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

  return { apps, hourly, hasHourlyData, currentApp };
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
