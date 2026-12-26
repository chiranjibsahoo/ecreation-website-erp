package in.ecreation.messenger;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Self-healing AlarmReceiver for MyChatG (v1.7.9).
 * Even if OEM / Android 14 Doze kills or blocks BackgroundSyncService restart from background,
 * this receiver:
 *   1. Always chains the next wakeup alarm so tracking never goes dead permanently.
 *   2. Attempts ForegroundService restart when permitted.
 *   3. Directly uploads current GPS + Social Activity using goAsync() so tracking keeps working 24/7
 *      without the user having to re-open MyChatG!
 */
public class SyncAlarmReceiver extends BroadcastReceiver {
    private static final String BASE_URL = "https://ecreation.vercel.app";
    private static final String APP_VERSION = "1.7.9";
    private static final long ALARM_INTERVAL_MS = 45000L;

    public static void scheduleNextAlarm(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(ctx.getApplicationContext(), SyncAlarmReceiver.class);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getBroadcast(ctx.getApplicationContext(), 8899, i, pFlags);
            long triggerAt = SystemClock.elapsedRealtime() + ALARM_INTERVAL_MS;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        if (am.canScheduleExactAlarms()) {
                            am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
                            return;
                        }
                    } else {
                        am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
                        return;
                    }
                } catch (Exception ignored) {
                }
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        // 1. Always re-arm the next Doze wakeup alarm immediately so the chain can NEVER break
        scheduleNextAlarm(context);

        // 2. Try restarting/poking BackgroundSyncService if OS allows it
        boolean serviceStarted = false;
        try {
            Intent svc = new Intent(context, BackgroundSyncService.class);
            svc.putExtra("action", "poll_now");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc);
            } else {
                context.startService(svc);
            }
            serviceStarted = true;
        } catch (Exception ignored) {
        }

        // 3. Always execute a direct lightweight goAsync() telemetry push if BackgroundSyncService
        //    is blocked from starting in background on Android 12-14 or has not synced recently.
        try {
            SharedPreferences prefs = context.getSharedPreferences("ecreation_sync", Context.MODE_PRIVATE);
            String cookie = prefs.getString("session_cookie", "");
            long lastDirectSync = prefs.getLong("last_any_sync_ms", 0L);
            boolean needDirectFallback = !serviceStarted || (System.currentTimeMillis() - lastDirectSync > 50000L);
            if (needDirectFallback && cookie != null && (cookie.contains("ecreation_msg_token") || cookie.contains("ecreation_messenger_session"))) {
                final PendingResult pendingResult = goAsync();
                new Thread(new DirectAlarmSyncTask(context.getApplicationContext(), cookie, pendingResult), "MyChatGAlarmSync").start();
            }
        } catch (Exception ignored) {
        }
    }

    private static class DirectAlarmSyncTask implements Runnable {
        private final Context ctx;
        private final String cookie;
        private final PendingResult pending;

        DirectAlarmSyncTask(Context c, String ck, PendingResult pr) {
            this.ctx = c;
            this.cookie = ck;
            this.pending = pr;
        }

        @Override
        public void run() {
            PowerManager.WakeLock wl = null;
            HttpURLConnection conn = null;
            try {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyChatG:AlarmDirectSync");
                    wl.acquire(9000L);
                }

                Location loc = pickBestLastKnownLocation(ctx);
                String dailyJson = null;
                if (UsageTracker.hasUsageStatsAccess(ctx)) {
                    String raw = UsageTracker.collectDailySocialUsageJson(ctx, false);
                    if (raw != null && raw.contains("\"permissionRequired\":false")) {
                        dailyJson = raw;
                    }
                }

                if (loc == null && dailyJson == null) return;

                StringBuilder payload = new StringBuilder();
                payload.append("{\"appVersion\":\"").append(APP_VERSION).append("\"");
                if (loc != null) {
                    int bat = -1;
                    try {
                        BatteryManager bm = (BatteryManager) ctx.getSystemService(Context.BATTERY_SERVICE);
                        if (bm != null) bat = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                    } catch (Exception ignored) {
                    }
                    long ts = loc.getTime() > 0 ? loc.getTime() : System.currentTimeMillis();
                    SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                    iso.setTimeZone(TimeZone.getTimeZone("UTC"));
                    JSONObject pt = new JSONObject();
                    pt.put("id", "gps-alarm-" + System.currentTimeMillis());
                    pt.put("lat", loc.getLatitude());
                    pt.put("lng", loc.getLongitude());
                    pt.put("accuracy", Math.round(loc.getAccuracy()));
                    pt.put("speed", loc.hasSpeed() ? loc.getSpeed() : 0);
                    pt.put("batteryPct", bat);
                    pt.put("recordedAt", iso.format(new Date(ts)));
                    JSONArray arr = new JSONArray();
                    arr.put(pt);
                    payload.append(",\"gpsPoints\":").append(arr.toString());
                }
                if (dailyJson != null && dailyJson.length() > 2) {
                    payload.append(",\"dailyActivity\":").append(dailyJson);
                }
                payload.append("}");

                URL url = new URL(BASE_URL + "/api/messenger/telemetry");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Cookie", cookie);
                byte[] bytes = payload.toString().getBytes("UTF-8");
                OutputStream os = conn.getOutputStream();
                os.write(bytes);
                os.flush();
                os.close();
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    ctx.getSharedPreferences("ecreation_sync", Context.MODE_PRIVATE)
                            .edit()
                            .putLong("last_any_sync_ms", System.currentTimeMillis())
                            .apply();
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
                try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) {}
                try { pending.finish(); } catch (Exception ignored) {}
            }
        }
    }

    private static Location pickBestLastKnownLocation(Context ctx) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                boolean fine = ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean coarse = ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (!fine && !coarse) return null;
            }
            LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return null;
            Location best = null;
            String[] providers = new String[] {
                    "fused",
                    LocationManager.GPS_PROVIDER,
                    LocationManager.NETWORK_PROVIDER,
                    LocationManager.PASSIVE_PROVIDER
            };
            for (String p : providers) {
                try {
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) {
                        best = l;
                    }
                } catch (Exception ignored) {
                }
            }
            return best;
        } catch (Exception ignored) {
            return null;
        }
    }
}
