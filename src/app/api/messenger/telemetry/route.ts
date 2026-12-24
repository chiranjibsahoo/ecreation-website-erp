import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import {
  getMessengerStorageHealth,
  listAllDailyActivities,
  listAllGpsLogs,
  listDailyActivities,
  listGpsLogs,
  listMessengerUsers,
  parseDeviceOsVersion,
  pushMessengerSignal,
  saveGpsLogsBatch,
  touchMessengerUserPresence,
  updateDeviceReportedVersion,
  upsertDailyActivity,
  type MessengerGpsLogRecord,
  type MessengerSignalRecord
} from '@/lib/messenger/messengerStore';
import { sendPushToUsers } from '@/lib/messenger/webPushServer';

async function requireAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token).valid;
}

/**
 * GET /api/messenger/telemetry?userId=...&date=YYYY-MM-DD
 * Admin-only endpoint to inspect GPS movement history & Daily Social/Screen Time summaries from Supabase.
 */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const mode = req.nextUrl.searchParams.get('mode') || '';
    const range = req.nextUrl.searchParams.get('range') || 'weekly';
    const userId = req.nextUrl.searchParams.get('userId') || '';
    const dateFilter = req.nextUrl.searchParams.get('date') || undefined;

    const [users, storageHealth] = await Promise.all([
      listMessengerUsers(),
      getMessengerStorageHealth()
    ]);

    const registeredUsers = users.map((u) => ({
      id: u.id,
      display_name: u.display_name,
      login_id: u.login_id,
      mobile_number: u.mobile_number,
      device_type: u.device_type,
      installed_version: parseDeviceOsVersion(u.bound_device_os).installedVersion,
      gps_tracking_enabled: u.gps_tracking_enabled,
      activity_tracking_enabled: u.activity_tracking_enabled,
      is_active: u.is_active,
      last_seen_at: u.last_seen_at
    }));

    // Multi-user GPS Activity & Stay Duration Report Mode (today | yesterday | weekly | all | custom date)
    // Uses IST (UTC+05:30) day boundaries so morning 8 AM to evening trips always match exact Indian calendar dates!
    if (mode === 'gps_report') {
      const IST_OFFSET_MS = 19800_000;
      const istNow = new Date(Date.now() + IST_OFFSET_MS);
      let targetDate = dateFilter;
      let startIso: string | undefined;
      let endIso: string | undefined;
      let sinceIso: string | undefined;

      if (!targetDate) {
        if (range === 'today') {
          targetDate = istNow.toISOString().slice(0, 10);
        } else if (range === 'yesterday') {
          targetDate = new Date(istNow.getTime() - 86400_000).toISOString().slice(0, 10);
        } else if (range === 'weekly') {
          const dStr = new Date(istNow.getTime() - 6 * 86400_000).toISOString().slice(0, 10);
          sinceIso = new Date(Date.parse(`${dStr}T00:00:00.000Z`) - IST_OFFSET_MS).toISOString();
        }
      }

      if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        startIso = new Date(Date.parse(`${targetDate}T00:00:00.000Z`) - IST_OFFSET_MS).toISOString();
        endIso = new Date(Date.parse(`${targetDate}T23:59:59.999Z`) - IST_OFFSET_MS).toISOString();
      }

      const [allGpsLogs, rawActivities] = await Promise.all([
        listAllGpsLogs({
          dateFilter: targetDate,
          startIso,
          endIso,
          sinceIso,
          limit: 3000
        }),
        listAllDailyActivities(
          targetDate ? targetDate : sinceIso ? sinceIso.slice(0, 10) : undefined,
          500
        )
      ]);

      const dailyActivities = targetDate
        ? rawActivities.filter((a) => a.activity_date === targetDate)
        : rawActivities;

      return NextResponse.json({
        range,
        activeDate: targetDate || '',
        users: registeredUsers,
        gpsLogs: allGpsLogs,
        dailyActivities,
        storageHealth
      });
    }

    // Multi-user Social Activity Report Mode (today | yesterday | weekly | monthly | total | custom date)
    if (mode === 'report') {
      const istNow = new Date(Date.now() + 19800_000);
      const istTodayIso = istNow.toISOString().slice(0, 10);
      let singleDate =
        dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter) ? dateFilter : '';
      let sinceIso: string | undefined;

      if (singleDate) {
        sinceIso = singleDate;
      } else if (range === 'daily' || range === 'today') {
        singleDate = istTodayIso;
        sinceIso = singleDate;
      } else if (range === 'yesterday') {
        singleDate = new Date(istNow.getTime() - 86400_000).toISOString().slice(0, 10);
        sinceIso = singleDate;
      } else if (range === 'weekly') {
        sinceIso = new Date(istNow.getTime() - 6 * 86400_000).toISOString().slice(0, 10);
      } else if (range === 'monthly') {
        sinceIso = new Date(istNow.getTime() - 29 * 86400_000).toISOString().slice(0, 10);
      }

      const rawActivities = await listAllDailyActivities(sinceIso, 500);
      const activities = singleDate
        ? rawActivities.filter((a) => a.activity_date === singleDate)
        : rawActivities;

      return NextResponse.json({
        range: singleDate && dateFilter ? 'custom' : range,
        activeDate: singleDate,
        sinceDate: sinceIso || 'all',
        untilDate: singleDate || istTodayIso,
        users: registeredUsers,
        activities,
        storageHealth
      });
    }

    const targetId =
      userId ||
      registeredUsers.find((u) => u.gps_tracking_enabled || u.activity_tracking_enabled)?.id ||
      registeredUsers[0]?.id ||
      '';

    if (!targetId) {
      return NextResponse.json({
        users: registeredUsers,
        selectedUserId: '',
        gpsLogs: [],
        dailyActivities: [],
        storageHealth
      });
    }

    const [gpsLogs, dailyActivities] = await Promise.all([
      listGpsLogs(targetId, dateFilter, 1500),
      listDailyActivities(targetId, 14)
    ]);

    return NextResponse.json({
      users: registeredUsers,
      selectedUserId: targetId,
      gpsLogs,
      latestGps: gpsLogs[0] || null,
      dailyActivities,
      storageHealth
    });
  } catch (err) {
    console.error('[GET /api/messenger/telemetry]', err);
    return NextResponse.json({ error: 'Failed to load tracking telemetry.' }, { status: 500 });
  }
}

/**
 * POST /api/messenger/telemetry
 * Device-authenticated low-bandwidth endpoint.
 * Strictly accepts GPS points ONLY if user.gps_tracking_enabled === true,
 * and Daily Social/Screen Activity ONLY if user.activity_tracking_enabled === true.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getAuthenticatedMessengerUser();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const users = await listMessengerUsers();
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return NextResponse.json({ error: 'Device revoked' }, { status: 401 });
    }

    const body = await req.json();
    let gpsSaved = 0;
    let activitySaved = false;
    let persistedToSupabase = false;

    // 1. GPS Batch (ONLY if this specific device is registered for GPS tracking!)
    if (Array.isArray(body.gpsPoints) && body.gpsPoints.length > 0) {
      if (!me.gps_tracking_enabled) {
        return NextResponse.json(
          { error: 'GPS tracking is not enabled for this device.' },
          { status: 403 }
        );
      }

      const validLogs: MessengerGpsLogRecord[] = body.gpsPoints
        .slice(0, 30)
        .filter(
          (p: Record<string, unknown>) =>
            typeof p.lat === 'number' &&
            typeof p.lng === 'number' &&
            !Number.isNaN(p.lat) &&
            !Number.isNaN(p.lng)
        )
        .map((p: Record<string, unknown>) => ({
          id:
            typeof p.id === 'string' && p.id.length > 6
              ? p.id
              : `gps-${crypto.randomUUID().slice(0, 12)}`,
          user_id: me.id,
          lat: Number(p.lat),
          lng: Number(p.lng),
          accuracy: Math.round(Number(p.accuracy || 0)),
          speed: Number(Number(p.speed || 0).toFixed(2)),
          battery_pct: typeof p.batteryPct === 'number' ? Math.round(p.batteryPct) : -1,
          recorded_at:
            typeof p.recordedAt === 'string' && !Number.isNaN(Date.parse(p.recordedAt))
              ? p.recordedAt
              : new Date().toISOString()
        }));

      if (validLogs.length > 0) {
        const res = await saveGpsLogsBatch(validLogs);
        gpsSaved = res.savedCount;
        persistedToSupabase = persistedToSupabase || res.persistedToSupabase;
      }
    }

    // 2. Daily Social & Screen View Time Summary (ONLY if this device is registered for Activity tracking!)
    if (body.dailyActivity && typeof body.dailyActivity === 'object') {
      if (!me.activity_tracking_enabled) {
        return NextResponse.json(
          { error: 'Social & screen time tracking is not enabled for this device.' },
          { status: 403 }
        );
      }

      const act = body.dailyActivity as {
        date?: string;
        totalScreenMinutes?: number;
        appBreakdown?: Record<string, number>;
        hourlyBreakdown?: Record<string, Record<string, number>>;
        appTimings?: Record<string, { openMin?: number; closeMin?: number }>;
        currentApp?: string;
        currentAppSinceMin?: number;
        currentAppElapsedMins?: number;
        liveApps?: Record<
          string,
          { openMin?: number; closeMin?: number; elapsedMins?: number; foreground?: boolean }
        >;
        recentAppsCount?: number;
        permissionRequired?: boolean;
        source?: string;
      };
      const istTodayIso = new Date(Date.now() + 19800_000).toISOString().slice(0, 10);
      const activityDate =
        typeof act.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(act.date)
          ? act.date
          : istTodayIso;

      // Load today's existing row so partial/web syncs NEVER wipe out Android APK 24h apps!
      const existingList = await listDailyActivities(me.id, 3);
      const existingToday = existingList.find((a) => a.activity_date === activityDate) || null;
      const existingMap =
        existingToday && existingToday.app_breakdown && typeof existingToday.app_breakdown === 'object'
          ? { ...existingToday.app_breakdown }
          : {};

      const incomingSource = String(act.source || 'android_apk').slice(0, 30);
      const cleanBreakdown: Record<string, number> = { ...existingMap };

      // Diagnostic flag when Android Usage Access is OFF
      if (act.permissionRequired === true) {
        cleanBreakdown['__perm_missing'] = 1;
      } else if (
        incomingSource === 'android_apk' &&
        act.appBreakdown &&
        Object.keys(act.appBreakdown).length > 0
      ) {
        delete cleanBreakdown['__perm_missing'];
      }

      if (act.appBreakdown && typeof act.appBreakdown === 'object') {
        for (const [appName, mins] of Object.entries(act.appBreakdown)) {
          const val = Math.max(0, Math.round(Number(mins) || 0));
          const trimmed = appName.trim().slice(0, 48);
          if (val > 0 && trimmed && !trimmed.startsWith('__')) {
            cleanBreakdown[trimmed] = Math.max(cleanBreakdown[trimmed] || 0, val);
          }
        }
      }

      let computedTotal = 0;
      for (const [k, v] of Object.entries(cleanBreakdown)) {
        if (!k.startsWith('__')) computedTotal += Math.max(0, Math.round(Number(v) || 0));
      }

      // Store ONLY currently open / live apps (explicit empty `{}` from android_apk clears closed apps immediately!)
      const incomingApp = typeof act.currentApp === 'string' ? act.currentApp.trim().slice(0, 40) : '';
      const existingIsApk = existingToday?.source === 'android_apk';
      const existingFreshMs = existingToday?.updated_at
        ? Date.now() - Date.parse(existingToday.updated_at)
        : Infinity;
      const hasExplicitLiveObject =
        incomingSource === 'android_apk' &&
        act.liveApps !== undefined &&
        act.liveApps !== null &&
        typeof act.liveApps === 'object';
      const allowLiveUpdate =
        (hasExplicitLiveObject || Boolean(incomingApp)) &&
        !(incomingSource === 'web_pwa' && existingIsApk && existingFreshMs < 600_000);

      if (allowLiveUpdate) {
        const nowEpochMin = Math.floor(Date.now() / 60000);

        for (const k of Object.keys(cleanBreakdown)) {
          const isLiveMetaKey =
            k.startsWith('__live|') ||
            k.startsWith('__live_since|') ||
            k.startsWith('__live_end|') ||
            k.startsWith('__live_elapsed|') ||
            k.startsWith('__live_fg|');
          if (!isLiveMetaKey) continue;
          if (hasExplicitLiveObject) {
            delete cleanBreakdown[k];
          } else if (k.startsWith('__live|') && nowEpochMin - (Number(cleanBreakdown[k]) || 0) > 10) {
            const staleApp = k.slice('__live|'.length);
            delete cleanBreakdown[k];
            delete cleanBreakdown[`__live_since|${staleApp}`];
            delete cleanBreakdown[`__live_end|${staleApp}`];
            delete cleanBreakdown[`__live_elapsed|${staleApp}`];
            delete cleanBreakdown[`__live_fg|${staleApp}`];
          } else if (k.startsWith('__live_fg|')) {
            delete cleanBreakdown[k];
          }
        }

        if (hasExplicitLiveObject && act.liveApps) {
          cleanBreakdown['__live_known'] = 1;
          for (const [rawName, info] of Object.entries(act.liveApps)) {
            const appName = rawName.trim().slice(0, 40);
            if (!appName || !info || typeof info !== 'object') continue;
            cleanBreakdown[`__live|${appName}`] = nowEpochMin;
            const oMin = Math.round(Number(info.openMin));
            const cMin = Math.round(Number(info.closeMin));
            const elMin = Math.round(Number(info.elapsedMins));
            if (!Number.isNaN(oMin) && oMin >= 0 && oMin <= 1439) {
              cleanBreakdown[`__live_since|${appName}`] = oMin;
            }
            if (!Number.isNaN(cMin) && cMin >= 0 && cMin <= 1439) {
              cleanBreakdown[`__live_end|${appName}`] = cMin;
            }
            if (!Number.isNaN(elMin) && elMin > 0) {
              cleanBreakdown[`__live_elapsed|${appName}`] = elMin;
            }
            if (info.foreground || appName === incomingApp) {
              cleanBreakdown[`__live_fg|${appName}`] = 1;
            }
            if (!cleanBreakdown[appName] || cleanBreakdown[appName] < 1) {
              cleanBreakdown[appName] = 1;
            }
          }
        }

        if (incomingApp) {
          cleanBreakdown[`__live|${incomingApp}`] = nowEpochMin;
          cleanBreakdown[`__live_fg|${incomingApp}`] = 1;
          if (
            typeof act.currentAppSinceMin === 'number' &&
            act.currentAppSinceMin >= 0 &&
            act.currentAppSinceMin <= 1439
          ) {
            cleanBreakdown[`__live_since|${incomingApp}`] = Math.round(act.currentAppSinceMin);
          }
          if (typeof act.currentAppElapsedMins === 'number' && act.currentAppElapsedMins > 0) {
            cleanBreakdown[`__live_elapsed|${incomingApp}`] = Math.round(act.currentAppElapsedMins);
          }
        }
      }
      if (typeof act.recentAppsCount === 'number' && act.recentAppsCount >= 0) {
        cleanBreakdown['__recent_count'] = Math.round(act.recentAppsCount);
      }

      // Store exact per-app Open Time (__fo|) and Close Time (__lc|) in minute-of-day (0..1439)
      if (act.appTimings && typeof act.appTimings === 'object') {
        for (const [appName, t] of Object.entries(act.appTimings)) {
          const trimmed = appName.trim().slice(0, 40);
          if (!trimmed || !t || typeof t !== 'object') continue;
          const oMin = Math.round(Number(t.openMin));
          const cMin = Math.round(Number(t.closeMin));
          if (!Number.isNaN(oMin) && oMin >= 0 && oMin <= 1439) {
            const prevFo = cleanBreakdown[`__fo|${trimmed}`];
            cleanBreakdown[`__fo|${trimmed}`] =
              typeof prevFo === 'number' ? Math.min(prevFo, oMin) : oMin;
          }
          if (!Number.isNaN(cMin) && cMin >= 0 && cMin <= 1439) {
            const prevLc = cleanBreakdown[`__lc|${trimmed}`];
            cleanBreakdown[`__lc|${trimmed}`] =
              typeof prevLc === 'number' ? Math.max(prevLc, cMin) : cMin;
          }
        }
      }

      // Store exact hour-by-hour per-app breakdown from Android UsageEvents (zero schema change!)
      if (act.hourlyBreakdown && typeof act.hourlyBreakdown === 'object') {
        for (const [hrKey, appsInHour] of Object.entries(act.hourlyBreakdown)) {
          const hrNum = Number(hrKey);
          if (!Number.isInteger(hrNum) || hrNum < 0 || hrNum > 23) continue;
          if (!appsInHour || typeof appsInHour !== 'object') continue;
          const hrPad = String(hrNum).padStart(2, '0');
          for (const [appName, mins] of Object.entries(appsInHour)) {
            const val = Math.max(0, Math.round(Number(mins) || 0));
            const trimmed = appName.trim().slice(0, 40);
            if (val > 0 && trimmed) {
              const hk = `__h${hrPad}|${trimmed}`;
              cleanBreakdown[hk] = Math.max(cleanBreakdown[hk] || 0, val);
            }
          }
        }
      }

      const totalScreenMinutes = Math.max(
        computedTotal,
        existingToday?.total_screen_minutes || 0,
        Math.round(Number(act.totalScreenMinutes || 0))
      );
      const finalSource = existingIsApk && incomingSource === 'web_pwa' ? 'android_apk' : incomingSource;

      const res = await upsertDailyActivity({
        id: `${me.id}:${activityDate}`,
        user_id: me.id,
        activity_date: activityDate,
        total_screen_minutes: totalScreenMinutes,
        app_breakdown: cleanBreakdown,
        source: finalSource,
        updated_at: new Date().toISOString()
      });
      activitySaved = true;
      persistedToSupabase = persistedToSupabase || res.persistedToSupabase;
    }

    await touchMessengerUserPresence(me.id);
    if (typeof body.appVersion === 'string' && body.appVersion.trim()) {
      await updateDeviceReportedVersion(me.id, body.appVersion.trim()).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      gpsSaved,
      activitySaved,
      persistedToSupabase
    });
  } catch (err) {
    console.error('[POST /api/messenger/telemetry]', err);
    return NextResponse.json({ error: 'Failed to save telemetry.' }, { status: 500 });
  }
}

/**
 * PUT /api/messenger/telemetry
 * Admin-only endpoint to trigger an audible GPS Alert Ringtone & instant live location refresh
 * on a specific approved mobile device.
 */
export async function PUT(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      userId?: string;
      message?: string;
    };

    if (body.action !== 'gps_alert' || !body.userId) {
      return NextResponse.json({ error: 'Valid action and userId are required.' }, { status: 400 });
    }

    const users = await listMessengerUsers();
    const target = users.find((u) => u.id === body.userId && u.is_active);
    if (!target) {
      return NextResponse.json({ error: 'Target device not found or inactive.' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const alertMsg =
      (body.message || '').trim().slice(0, 180) ||
      'Admin has sent a GPS Alert Ping. Please check your phone and keep SecureComm open for live location.';

    const sig: MessengerSignalRecord = {
      id: `gps-alert-${crypto.randomUUID()}`,
      call_id: `gps-alert-${Date.now()}`,
      room_id: `gps:${target.id}`,
      from_user_id: 'admin',
      from_user_name: 'Admin GPS Alert',
      to_user_id: target.id,
      signal_type: 'gps_alert',
      call_mode: 'audio',
      payload: {
        message: alertMsg,
        triggeredAt: nowIso
      },
      created_at: nowIso
    };

    await pushMessengerSignal(sig);

    let pushDispatched = false;
    try {
      await sendPushToUsers([target.id], {
        title: 'GPS Alert Ping from Admin',
        body: alertMsg,
        url: '/messenger?gps_alert=1',
        tag: 'ecreation-gps-alert'
      });
      pushDispatched = true;
    } catch {
      // push optional if device hasn't subscribed yet
    }

    const onlineThresholdMs = 90_000;
    const isOnline = target.last_seen_at
      ? Date.now() - new Date(target.last_seen_at).getTime() < onlineThresholdMs
      : false;

    return NextResponse.json({
      success: true,
      signalId: sig.id,
      targetName: target.display_name,
      deviceOnline: isOnline,
      pushSent: pushDispatched ? 1 : 0,
      triggeredAt: nowIso
    });
  } catch (err) {
    console.error('[PUT /api/messenger/telemetry]', err);
    return NextResponse.json({ error: 'Failed to trigger GPS alert.' }, { status: 500 });
  }
}
