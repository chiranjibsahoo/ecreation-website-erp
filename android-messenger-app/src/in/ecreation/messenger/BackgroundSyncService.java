package in.ecreation.messenger;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.CookieManager;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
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
 * 24/7 Native Android Foreground Service for MyChatG.
 * Keeps Last Seen, Live GPS Location (+ Offline Road Queue), Admin GPS Alert Siren,
 * Live App Detection & 1st-Message Hanuman Chalisa Alerts running reliably 24/7.
 */
public class BackgroundSyncService extends Service {
    private static final String BASE_URL = "https://ecreation.vercel.app";
    private static final String APP_VERSION = "1.7.9";
    private static final String SYNC_CHANNEL_ID = "ecreation_bg_sync_v2";
    private static final String ALERT_CHANNEL_ID = "ecreation_incoming_calls";
    private static final String GPS_ALERT_CHANNEL_ID = "ecreation_gps_alerts_v2";
    private static final String MSG_CHANNEL_ID = "ecreation_msg_hanuman_v6";
    private static final String MSG_OTA_CHANNEL_ID = "ecreation_msg_hanuman_ota_v7";
    private static final String OTA_TONE_FILE = "hanuman_tone_ota.wav";
    private static final int FOREGROUND_NOTIF_ID = 1001;
    private static final long ACTIVE_CHECK_INTERVAL_MS = 10000L;  // Check live app & messages every 10s when awake
    private static final long IDLE_CHECK_INTERVAL_MS = 30000L;    // Check messages every 30s when locked
    private static final long GPS_MOVE_MIN_INTERVAL_MS = 15000L;  // Upload moving road trip waypoint every 15s
    private static final long STATIONARY_HEARTBEAT_MS = 120000L;  // Upload every 2m when stationary/locked
    private static final float MOVE_THRESHOLD_METERS = 15f;       // Moving if >= 15m from last uploaded GPS fix

    private volatile boolean running = false;
    private volatile boolean locationListenerRegistered = false;
    private Thread workerThread;
    private String lastNotifiedAlertId = "";
    private String lastNotifiedMsgId = "";
    private volatile Location latestFix = null;
    private Location lastUploadedFix = null;
    private long lastUploadedAtMs = 0L;
    private long lastActivityUploadedAtMs = 0L;
    private long lastToneCheckAtMs = 0L;
    private String lastUploadedCurrentApp = "";
    private int loopCycleCount = 0;
    private LocationListener passiveListener;
    private ConnectivityManager.NetworkCallback netCallback;
    private volatile long lastImmediateTriggerMs = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
        lastNotifiedMsgId = prefs.getString("last_notified_msg_id", "");
        lastNotifiedAlertId = prefs.getString("last_notified_alert_id", "");
        createChannels();
        startForegroundSafe();
        registerLocationUpdates();
        registerNetworkCallback();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String cookie = intent.getStringExtra("cookie");
            if (cookie != null && cookie.length() > 0) {
                SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
                prefs.edit().putString("session_cookie", cookie).apply();
            }
            if ("poll_now".equals(intent.getStringExtra("action"))) {
                new Thread(new ImmediatePollTask(this), "MyChatGWakePoll").start();
            }
        }
        startForegroundSafe();
        startWorkerIfNeeded();
        scheduleNextDozeWakeAlarm();
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep background message & GPS alerts alive even if user swipes MyChatG off from Recents!
        try {
            SyncAlarmReceiver.scheduleNextAlarm(getApplicationContext());
            Intent restart = new Intent(getApplicationContext(), SyncAlarmReceiver.class);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_ONE_SHOT;
            PendingIntent pi = PendingIntent.getBroadcast(getApplicationContext(), 7788, restart, pFlags);
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 2500L, pi);
            }
        } catch (Exception ignored) {
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        running = false;
        locationListenerRegistered = false;
        if (workerThread != null) {
            workerThread.interrupt();
        }
        try {
            if (netCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) cm.unregisterNetworkCallback(netCallback);
            }
        } catch (Exception ignored) {
        }
        try {
            if (passiveListener != null) {
                LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
                if (lm != null) lm.removeUpdates(passiveListener);
            }
        } catch (Exception ignored) {
        }
        // Re-arm SyncAlarmReceiver on service kill so OEM force-stop recovery works
        SyncAlarmReceiver.scheduleNextAlarm(getApplicationContext());
        super.onDestroy();
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            try { nm.deleteNotificationChannel("ecreation_bg_sync"); } catch (Exception ignored) {}
            NotificationChannel bg = new NotificationChannel(
                    SYNC_CHANNEL_ID,
                    "MyChatG Live Connection",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            bg.setDescription("Keeps MyChatG connected for instant messages, live YouTube/app monitor & safety tracking");
            bg.setSound(null, null);
            bg.enableVibration(false);
            bg.setShowBadge(false);
            bg.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(bg);

            NotificationChannel alert = new NotificationChannel(
                    ALERT_CHANNEL_ID,
                    "Incoming Calls & GPS Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alert.enableVibration(true);
            alert.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(alert);

            Uri gpsRingUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (gpsRingUri == null) gpsRingUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            NotificationChannel gpsCh = new NotificationChannel(
                    GPS_ALERT_CHANNEL_ID,
                    "Admin Urgent GPS Siren Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            gpsCh.setDescription("Loud Admin GPS Alert Siren that rings even on vibrate or locked screen");
            gpsCh.enableVibration(true);
            gpsCh.setVibrationPattern(new long[] { 0, 500, 150, 500, 150, 500 });
            gpsCh.enableLights(true);
            gpsCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            try { gpsCh.setBypassDnd(true); } catch (Exception ignored) {}
            if (gpsRingUri != null) gpsCh.setSound(gpsRingUri, alarmAttrs);
            nm.createNotificationChannel(gpsCh);

            // Wipe legacy channels that might have OS default sound cached
            String[] legacyChannels = new String[] {
                    "ecreation_msg_alerts_v2",
                    "ecreation_msg_hanuman_v3",
                    "ecreation_msg_hanuman_v4",
                    "ecreation_msg_hanuman_v5",
                    "ecreation_msg_hanuman_ota_v6"
            };
            for (String oldId : legacyChannels) {
                try { nm.deleteNotificationChannel(oldId); } catch (Exception ignored) {}
            }

            Uri bundledTone = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.hanuman_tone);
            AudioAttributes notifAttrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();

            // Dedicated high-priority devotional Hanuman Chalisa channel (OS-whitelisted custom sound on Notification volume even in Doze!)
            NotificationChannel msgCh = new NotificationChannel(
                    MSG_CHANNEL_ID,
                    "MyChatG Jai Hanuman Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            msgCh.setDescription("Instant heads-up message banners with Jai Jai Hanuman Gosai devotional chant even when locked or closed");
            msgCh.enableVibration(true);
            msgCh.setVibrationPattern(new long[] { 0, 220, 120, 220 });
            msgCh.enableLights(true);
            msgCh.setShowBadge(true);
            msgCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            msgCh.setSound(bundledTone, notifAttrs);
            nm.createNotificationChannel(msgCh);

            NotificationChannel otaCh = new NotificationChannel(
                    MSG_OTA_CHANNEL_ID,
                    "MyChatG Custom OTA Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            otaCh.setDescription("OTA updated MyChatG message alerts");
            otaCh.enableVibration(true);
            otaCh.setVibrationPattern(new long[] { 0, 220, 120, 220 });
            otaCh.enableLights(true);
            otaCh.setShowBadge(true);
            otaCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            otaCh.setSound(null, null);
            nm.createNotificationChannel(otaCh);
        }
    }

    private void startForegroundSafe() {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, 1001, openIntent, pFlags);

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, SYNC_CHANNEL_ID)
                    : new Notification.Builder(this);

            Notification n = b
                    .setSmallIcon(android.R.drawable.ic_lock_lock)
                    .setContentTitle("MyChatG")
                    .setContentText("Connected • Encrypted messages & live protection active")
                    .setContentIntent(pi)
                    .setOngoing(true)
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                boolean hasFineOrCoarse = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean hasBgLoc = Build.VERSION.SDK_INT < 29
                        || checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
                int fgsType;
                if (Build.VERSION.SDK_INT >= 34) {
                    // On Android 14+, omit DATA_SYNC when LOCATION or REMOTE_MESSAGING applies so OS never stops FGS at 6-hour DATA_SYNC cap!
                    fgsType = (hasFineOrCoarse && hasBgLoc)
                            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                            : ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING;
                } else {
                    fgsType = hasFineOrCoarse
                            ? (ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION | ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                            : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
                }
                try {
                    startForeground(FOREGROUND_NOTIF_ID, n, fgsType);
                } catch (SecurityException se) {
                    int fallbackType = Build.VERSION.SDK_INT >= 34
                            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
                            : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
                    try {
                        startForeground(FOREGROUND_NOTIF_ID, n, fallbackType);
                    } catch (SecurityException se2) {
                        startForeground(FOREGROUND_NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                    }
                }
                return;
            }
            startForeground(FOREGROUND_NOTIF_ID, n);
        } catch (Exception ignored) {
        }
    }

    private void registerLocationUpdates() {
        if (locationListenerRegistered) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                boolean fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (!fine && !coarse) return;
            }
            final LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return;

            passiveListener = new BgLocationListener(this);
            locationListenerRegistered = true;
            new Handler(Looper.getMainLooper()).post(new RegisterLocTask(lm, passiveListener));
        } catch (Exception ignored) {
        }
    }

    private static class BgLocationListener implements LocationListener {
        private final BackgroundSyncService svc;
        BgLocationListener(BackgroundSyncService s) { this.svc = s; }
        @Override public void onLocationChanged(Location loc) {
            if (loc == null) return;
            svc.latestFix = loc;
            long now = System.currentTimeMillis();
            boolean movedEnough = svc.lastUploadedFix == null || svc.lastUploadedFix.distanceTo(loc) >= MOVE_THRESHOLD_METERS;
            if (movedEnough && (now - svc.lastUploadedAtMs) >= GPS_MOVE_MIN_INTERVAL_MS && (now - svc.lastImmediateTriggerMs) >= 12000L) {
                svc.lastImmediateTriggerMs = now;
                new Thread(new ImmediatePollTask(svc), "MyChatGMovePush").start();
            }
        }
        @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
        @Override public void onProviderEnabled(String provider) {}
        @Override public void onProviderDisabled(String provider) {}
    }

    private void registerNetworkCallback() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            netCallback = new NetReconnectCallback(this);
            NetworkRequest req = new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build();
            cm.registerNetworkCallback(req, netCallback);
        } catch (Exception ignored) {
        }
    }

    private static class NetReconnectCallback extends ConnectivityManager.NetworkCallback {
        private final BackgroundSyncService svc;
        NetReconnectCallback(BackgroundSyncService s) { this.svc = s; }
        @Override
        public void onAvailable(Network network) {
            long now = System.currentTimeMillis();
            if ((now - svc.lastImmediateTriggerMs) >= 8000L) {
                svc.lastImmediateTriggerMs = now;
                new Thread(new ImmediatePollTask(svc), "MyChatGNetWake").start();
            }
        }
    }

    private static class RegisterLocTask implements Runnable {
        private final LocationManager lm;
        private final LocationListener listener;
        RegisterLocTask(LocationManager l, LocationListener ll) { this.lm = l; this.listener = ll; }
        @Override
        @SuppressWarnings("deprecation")
        public void run() {
            try {
                try {
                    if (lm.getAllProviders().contains("fused") && lm.isProviderEnabled("fused")) {
                        lm.requestLocationUpdates("fused", 12000L, 10f, listener);
                    }
                } catch (Exception ignoredFused) {
                }
                if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 12000L, 10f, listener);
                }
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 15000L, 15f, listener);
                }
                try {
                    lm.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, 12000L, 10f, listener);
                } catch (Exception ignored2) {
                }
            } catch (Exception ignored) {
            }
        }
    }

    private static boolean hasValidSessionCookie(String cookie) {
        return cookie != null && (cookie.contains("ecreation_msg_token") || cookie.contains("ecreation_messenger_session"));
    }

    private String getSessionCookie() {
        try {
            String live = CookieManager.getInstance().getCookie(BASE_URL);
            if (hasValidSessionCookie(live)) {
                SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
                prefs.edit().putString("session_cookie", live).apply();
                return live;
            }
        } catch (Exception ignored) {
        }
        SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
        return prefs.getString("session_cookie", "");
    }

    private Location getBestLocation() {
        Location best = latestFix;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                boolean fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (!fine && !coarse) return best;
            }
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return best;

            String[] providers = new String[] {
                    "fused",
                    LocationManager.GPS_PROVIDER,
                    LocationManager.NETWORK_PROVIDER,
                    LocationManager.PASSIVE_PROVIDER
            };
            for (String p : providers) {
                try {
                    Location l = lm.getLastKnownLocation(p);
                    if (l == null) continue;
                    if (best == null || l.getTime() > best.getTime()) {
                        best = l;
                    }
                } catch (Exception ignored) {
                }
            }
        } catch (Exception ignored) {
        }
        return best;
    }

    private void nudgeActiveLocationIfStale(Location currentBest, long nowMs) {
        if (currentBest != null && (nowMs - currentBest.getTime()) <= 20000L) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                boolean fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (!fine && !coarse) return;
            }
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null || passiveListener == null) return;
            new Handler(Looper.getMainLooper()).post(new SingleFixTask(lm, passiveListener));
        } catch (Exception ignored) {
        }
    }

    private static class SingleFixTask implements Runnable {
        private final LocationManager lm;
        private final LocationListener listener;
        SingleFixTask(LocationManager l, LocationListener ll) { this.lm = l; this.listener = ll; }
        @Override
        @SuppressWarnings("deprecation")
        public void run() {
            try {
                if (lm.getAllProviders().contains("fused") && lm.isProviderEnabled("fused")) {
                    lm.requestSingleUpdate("fused", listener, Looper.getMainLooper());
                    return;
                }
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    lm.requestSingleUpdate(LocationManager.NETWORK_PROVIDER, listener, Looper.getMainLooper());
                }
                if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    lm.requestSingleUpdate(LocationManager.GPS_PROVIDER, listener, Looper.getMainLooper());
                }
            } catch (Exception ignored) {
            }
        }
    }

    private int getBatteryPct() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        } catch (Exception ignored) {
        }
        return -1;
    }

    private void scheduleNextDozeWakeAlarm() {
        SyncAlarmReceiver.scheduleNextAlarm(getApplicationContext());
    }

    private static class ImmediatePollTask implements Runnable {
        private final BackgroundSyncService svc;
        ImmediatePollTask(BackgroundSyncService s) { this.svc = s; }
        @Override
        public void run() {
            PowerManager.WakeLock wl = null;
            try {
                PowerManager pm = (PowerManager) svc.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyChatG:DozePoll");
                    wl.acquire(8000L);
                }
                String cookie = svc.getSessionCookie();
                if (hasValidSessionCookie(cookie)) {
                    svc.pollSignalsAndMessages(cookie);
                    svc.pushLiveGpsSmart(cookie, false);
                }
            } catch (Exception ignored) {
            } finally {
                try {
                    if (wl != null && wl.isHeld()) wl.release();
                } catch (Exception ignored) {
                }
                svc.scheduleNextDozeWakeAlarm();
            }
        }
    }

    private void startWorkerIfNeeded() {
        if (running) return;
        running = true;
        workerThread = new Thread(new SyncLoopTask(this), "MyChatGBgSync");
        workerThread.setDaemon(true);
        workerThread.start();
    }

    private static class SyncLoopTask implements Runnable {
        private final BackgroundSyncService svc;
        SyncLoopTask(BackgroundSyncService s) { this.svc = s; }
        @Override
        public void run() {
            while (svc.running) {
                try {
                    String cookie = svc.getSessionCookie();
                    if (hasValidSessionCookie(cookie)) {
                        // 1. Always check for new messages & Admin GPS alerts (15s when awake, 30s when locked)
                        svc.pollSignalsAndMessages(cookie);
                        // 2. Sync OTA notification tone if updated on server (every 10 mins)
                        svc.syncCustomToneOtaIfNeeded();
                        // 3. Instant live app switch upload + Smart Adaptive GPS
                        svc.pushLiveGpsSmart(cookie, false);
                        svc.loopCycleCount++;
                        long sleepMs = svc.isScreenInteractive() ? ACTIVE_CHECK_INTERVAL_MS : IDLE_CHECK_INTERVAL_MS;
                        try {
                            Thread.sleep(sleepMs);
                        } catch (InterruptedException e) {
                            break;
                        }
                        continue;
                    }
                } catch (Exception ignored) {
                }
                try {
                    Thread.sleep(IDLE_CHECK_INTERVAL_MS);
                } catch (InterruptedException e) {
                    break;
                }
            }
        }
    }

    private boolean isScreenInteractive() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                return pm.isInteractive();
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    private void pushLiveGpsSmart(String cookie, boolean force) {
        // Re-verify location listeners periodically (~5 min) in case GPS toggle or Doze dropped them
        if (!locationListenerRegistered || (loopCycleCount > 0 && loopCycleCount % 15 == 0)) {
            locationListenerRegistered = false;
            registerLocationUpdates();
        }
        Location loc = getBestLocation();
        long now = System.currentTimeMillis();
        nudgeActiveLocationIfStale(loc, now);
        loc = getBestLocation();

        boolean needGps = false;
        if (loc != null) {
            if (force || lastUploadedFix == null) {
                needGps = true;
            } else {
                float moved = lastUploadedFix.distanceTo(loc);
                long elapsed = now - lastUploadedAtMs;
                if ((moved >= MOVE_THRESHOLD_METERS && elapsed >= GPS_MOVE_MIN_INTERVAL_MS) || elapsed >= STATIONARY_HEARTBEAT_MS) {
                    needGps = true;
                }
            }
        }

        // Collect live open foreground app (Snapchat, Instagram, YouTube, etc.) in background!
        String dailyJson = null;
        String currentApp = "";
        boolean needActivity = false;
        long actElapsed = now - lastActivityUploadedAtMs;
        if (UsageTracker.hasUsageStatsAccess(this)) {
            String raw = UsageTracker.collectDailySocialUsageJson(this, false);
            if (raw != null && raw.contains("\"permissionRequired\":false")) {
                dailyJson = raw;
                String parsedCur = extractSimpleString(raw, "\"currentApp\":\"");
                int laIdx = raw.indexOf("\"liveApps\":{");
                int laEnd = laIdx >= 0 ? raw.indexOf("}}", laIdx) : -1;
                if (laEnd < 0 && laIdx >= 0) laEnd = raw.indexOf("}", laIdx + 10);
                String laSig = (laIdx >= 0 && laEnd > laIdx) ? raw.substring(laIdx, Math.min(raw.length(), laEnd + 2)) : "{}";
                currentApp = (parsedCur != null ? parsedCur : "none") + "#" + laSig.hashCode();
                boolean appChanged = !currentApp.equals(lastUploadedCurrentApp);
                if (force || appChanged || (isScreenInteractive() && actElapsed >= 20000L) || actElapsed >= STATIONARY_HEARTBEAT_MS) {
                    needActivity = true;
                }
            }
        } else if (force || actElapsed >= STATIONARY_HEARTBEAT_MS) {
            // Report missing Usage Access diagnostic once every 10 mins so Admin knows why third-party apps aren't visible
            SimpleDateFormat df = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            String dt = df.format(new Date(now));
            dailyJson = "{\"permissionRequired\":true,\"date\":\"" + dt + "\",\"source\":\"android_apk\"}";
            needActivity = true;
        }

        boolean hasQueuedGps = getOfflineGpsQueueSize() > 0;
        if (!needGps && !needActivity && !hasQueuedGps) return;
        pushCombinedTelemetry(cookie, needGps ? loc : null, needActivity ? dailyJson : null, currentApp);
    }

    private int getOfflineGpsQueueSize() {
        try {
            String raw = getSharedPreferences("ecreation_sync", MODE_PRIVATE).getString("offline_gps_queue", "[]");
            return new JSONArray(raw).length();
        } catch (Exception e) {
            return 0;
        }
    }

    private void enqueueOfflineGpsPoint(JSONObject pt) {
        if (pt == null) return;
        try {
            SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
            JSONArray arr = new JSONArray(prefs.getString("offline_gps_queue", "[]"));
            arr.put(pt);
            if (arr.length() > 120) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - 120; i < arr.length(); i++) {
                    trimmed.put(arr.get(i));
                }
                arr = trimmed;
            }
            prefs.edit().putString("offline_gps_queue", arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    private void pushCombinedTelemetry(String cookie, Location loc, String dailyActivityJson, String currentApp) {
        HttpURLConnection conn = null;
        JSONObject freshPt = null;
        int sentQueuedCount = 0;
        try {
            SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
            JSONArray queuedArr = new JSONArray(prefs.getString("offline_gps_queue", "[]"));
            JSONArray sendBatch = new JSONArray();
            int maxFromQueue = Math.min(queuedArr.length(), loc != null ? 29 : 30);
            for (int i = 0; i < maxFromQueue; i++) {
                sendBatch.put(queuedArr.getJSONObject(i));
            }
            sentQueuedCount = maxFromQueue;

            if (loc != null) {
                SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                String isoNow = sdf.format(new Date());
                freshPt = new JSONObject();
                freshPt.put("id", "bg-" + System.currentTimeMillis());
                freshPt.put("lat", loc.getLatitude());
                freshPt.put("lng", loc.getLongitude());
                freshPt.put("accuracy", Math.round(loc.getAccuracy()));
                freshPt.put("speed", loc.getSpeed());
                freshPt.put("batteryPct", getBatteryPct());
                freshPt.put("recordedAt", isoNow);
                sendBatch.put(freshPt);
            }

            StringBuilder payload = new StringBuilder();
            payload.append("{\"appVersion\":\"").append(APP_VERSION).append("\"");
            if (sendBatch.length() > 0) {
                payload.append(",\"gpsPoints\":").append(sendBatch.toString());
            }
            if (dailyActivityJson != null && dailyActivityJson.length() > 2) {
                payload.append(",\"dailyActivity\":").append(dailyActivityJson);
            }
            payload.append("}");

            URL url = new URL(BASE_URL + "/api/messenger/telemetry");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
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
                long doneMs = System.currentTimeMillis();
                prefs.edit().putLong("last_any_sync_ms", doneMs).apply();
                if (sentQueuedCount > 0) {
                    JSONArray remaining = new JSONArray();
                    for (int i = sentQueuedCount; i < queuedArr.length(); i++) {
                        remaining.put(queuedArr.get(i));
                    }
                    prefs.edit().putString("offline_gps_queue", remaining.toString()).apply();
                }
                if (loc != null) {
                    lastUploadedFix = loc;
                    lastUploadedAtMs = doneMs;
                }
                if (dailyActivityJson != null) {
                    lastActivityUploadedAtMs = doneMs;
                    if (currentApp != null && currentApp.length() > 0) {
                        lastUploadedCurrentApp = currentApp;
                    }
                }
            } else if (freshPt != null) {
                enqueueOfflineGpsPoint(freshPt);
                lastUploadedFix = loc;
                lastUploadedAtMs = System.currentTimeMillis();
            }
        } catch (Exception ignored) {
            if (freshPt != null) {
                enqueueOfflineGpsPoint(freshPt);
                lastUploadedFix = loc;
                lastUploadedAtMs = System.currentTimeMillis();
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void pollSignalsAndMessages(String cookie) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE_URL + "/api/messenger/signal?cv=" + APP_VERSION);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Cookie", cookie);

            if (conn.getResponseCode() != 200) return;
            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            String body = sb.toString();

            // 1. Check for Admin GPS Alert Ring signal (always pick NEWEST gps-alert- ID in payload!)
            if (body.contains("\"signal_type\":\"gps_alert\"")) {
                String alertId = extractLastJsonField(body, "gps-alert-");
                if (alertId != null && !alertId.equals(lastNotifiedAlertId)) {
                    lastNotifiedAlertId = alertId;
                    getSharedPreferences("ecreation_sync", MODE_PRIVATE)
                            .edit().putString("last_notified_alert_id", alertId).apply();
                    triggerUrgentGpsAlertRing();
                    pushLiveGpsSmart(cookie, true);
                }
            }

            // 2. Check for brand-new unread message while app is closed or phone is locked
            int luIdx = body.indexOf("\"latestUnread\":{");
            if (luIdx >= 0) {
                String sub = body.substring(luIdx, Math.min(body.length(), luIdx + 360));
                String msgId = extractSimpleString(sub, "\"id\":\"");
                String sender = extractSimpleString(sub, "\"sender_name\":\"");
                String msgType = extractSimpleString(sub, "\"message_type\":\"");
                if (msgId != null && msgId.length() > 3 && !msgId.equals(lastNotifiedMsgId)) {
                    lastNotifiedMsgId = msgId;
                    SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
                    boolean alreadyAlerted = prefs.getBoolean("idle_alert_sent", false);
                    boolean shouldPlaySound = !alreadyAlerted;
                    if (!alreadyAlerted) {
                        prefs.edit()
                                .putString("last_notified_msg_id", msgId)
                                .putBoolean("idle_alert_sent", true)
                                .apply();
                    } else {
                        prefs.edit().putString("last_notified_msg_id", msgId).apply();
                    }
                    String previewLine = "image".equals(msgType)
                            ? "Sent you a photo — Tap to open MyChatG"
                            : "document".equals(msgType)
                            ? "Sent you a document — Tap to open MyChatG"
                            : "New encrypted message — Tap to open & reply";
                    showMessageHeadsUpNotification(
                            (sender != null && sender.length() > 0 ? sender : "MyChatG") + " sent a message",
                            previewLine,
                            2026,
                            shouldPlaySound
                    );
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String extractLastJsonField(String src, String prefix) {
        int i = src.lastIndexOf(prefix);
        if (i < 0) return null;
        int end = src.indexOf('"', i);
        return end > i ? src.substring(i, end) : null;
    }

    private static String extractSimpleString(String src, String keyPrefix) {
        int i = src.indexOf(keyPrefix);
        if (i < 0) return null;
        int start = i + keyPrefix.length();
        int end = src.indexOf('"', start);
        return end > start ? src.substring(start, end) : null;
    }

    private void triggerUrgentGpsAlertRing() {
        PowerManager.WakeLock sirenLock = null;
        try {
            wakeScreenBriefly();
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                sirenLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyChatG:GpsAlertSiren");
                sirenLock.acquire(10000L);
            }

            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) {
                long[] pat = new long[] { 0, 500, 150, 500, 150, 500, 150, 500 };
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createWaveform(pat, -1));
                } else {
                    v.vibrate(pat, -1);
                }
            }

            // Use USAGE_ALARM via MediaPlayer so sound plays LOUD & CLEAR even if Ringtone is muted / Vibrate mode / backgrounded!
            AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            MediaPlayer mp = null;
            Uri[] candidates = new Uri[] {
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            };
            for (Uri u : candidates) {
                if (u == null) continue;
                try {
                    MediaPlayer candidate = new MediaPlayer();
                    candidate.setAudioAttributes(alarmAttrs);
                    candidate.setDataSource(getApplicationContext(), u);
                    candidate.setLooping(true);
                    candidate.prepare();
                    mp = candidate;
                    break;
                } catch (Exception ignored) {
                }
            }
            if (mp == null) {
                try {
                    android.content.res.AssetFileDescriptor afd = getResources().openRawResourceFd(R.raw.hanuman_tone);
                    if (afd != null) {
                        MediaPlayer fallbackMp = new MediaPlayer();
                        fallbackMp.setAudioAttributes(alarmAttrs);
                        fallbackMp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                        afd.close();
                        fallbackMp.setLooping(true);
                        fallbackMp.prepare();
                        mp = fallbackMp;
                    }
                } catch (Exception ignored) {
                }
            }
            if (mp != null) {
                mp.setVolume(1.0f, 1.0f);
                mp.start();
                new Handler(Looper.getMainLooper()).postDelayed(new StopMediaTask(mp, sirenLock), 8000L);
            } else {
                if (sirenLock != null && sirenLock.isHeld()) sirenLock.release();
            }
        } catch (Exception ignored) {
            try { if (sirenLock != null && sirenLock.isHeld()) sirenLock.release(); } catch (Exception ignored2) {}
        }
        showGpsHeadsUpNotification(
                "GPS Alert Ping from Admin",
                "Admin requested your live location — tap to open MyChatG",
                3030
        );
    }

    private static class StopMediaTask implements Runnable {
        private final MediaPlayer player;
        private final PowerManager.WakeLock wakeLock;
        StopMediaTask(MediaPlayer p, PowerManager.WakeLock wl) { this.player = p; this.wakeLock = wl; }
        @Override
        public void run() {
            try { if (player.isPlaying()) player.stop(); } catch (Exception ignored) {}
            try { player.release(); } catch (Exception ignored) {}
            try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
        }
    }

    private void showGpsHeadsUpNotification(String title, String body, int notifId) {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, notifId, openIntent, pFlags);

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, GPS_ALERT_CHANNEL_ID)
                    : new Notification.Builder(this);

            b.setSmallIcon(android.R.drawable.ic_dialog_alert)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .setCategory(Notification.CATEGORY_ALARM)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setPriority(Notification.PRIORITY_MAX);

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(notifId, b.build());
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private void wakeScreenBriefly() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isInteractive()) {
                PowerManager.WakeLock wl = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                        "MyChatG:MsgWake"
                );
                wl.acquire(4500L);
            }
        } catch (Exception ignored) {
        }
    }

    private void syncCustomToneOtaIfNeeded() {
        long now = System.currentTimeMillis();
        if (now - lastToneCheckAtMs < 600000L) return; // Check every 10 minutes
        lastToneCheckAtMs = now;

        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE_URL + "/sounds/hanuman-tone.wav");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(12000);
            if (conn.getResponseCode() != 200) return;

            String serverTag = conn.getHeaderField("ETag");
            if (serverTag == null || serverTag.length() == 0) {
                serverTag = String.valueOf(conn.getContentLength());
            }
            SharedPreferences prefs = getSharedPreferences("ecreation_sync", MODE_PRIVATE);
            String savedTag = prefs.getString("ota_tone_tag", "");
            File target = new File(getFilesDir(), OTA_TONE_FILE);
            if (target.exists() && target.length() > 10000L && serverTag.equals(savedTag)) {
                return; // Already up to date
            }

            File tmp = new File(getFilesDir(), OTA_TONE_FILE + ".tmp");
            InputStream is = conn.getInputStream();
            FileOutputStream fos = new FileOutputStream(tmp);
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
            fos.flush();
            fos.close();
            is.close();

            if (tmp.length() > 10000L) {
                if (target.exists()) target.delete();
                if (tmp.renameTo(target)) {
                    prefs.edit().putString("ota_tone_tag", serverTag).apply();
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static class ReleasePlayerListener implements MediaPlayer.OnCompletionListener {
        private final PowerManager.WakeLock wakeLock;
        ReleasePlayerListener(PowerManager.WakeLock wl) { this.wakeLock = wl; }
        @Override
        public void onCompletion(MediaPlayer mp) {
            try { mp.release(); } catch (Exception ignored) {}
            try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
        }
    }

    private void playHanumanToneDirect() {
        PowerManager.WakeLock audioLock = null;
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getRingerMode() == AudioManager.RINGER_MODE_SILENT) {
                return;
            }
            boolean useNotifStream = true;
            if (am != null) {
                int nVol = am.getStreamVolume(AudioManager.STREAM_NOTIFICATION);
                int mVol = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                if (nVol <= 0 && mVol > 0) useNotifStream = false;
            }
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(useNotifStream ? AudioAttributes.USAGE_NOTIFICATION : AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();

            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                audioLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyChatG:HanumanAudio");
                audioLock.acquire(7000L);
            }

            MediaPlayer mp = null;
            File otaFile = new File(getFilesDir(), OTA_TONE_FILE);
            if (otaFile.exists() && otaFile.length() > 10000L) {
                try {
                    mp = new MediaPlayer();
                    mp.setAudioAttributes(attrs);
                    mp.setDataSource(otaFile.getAbsolutePath());
                    mp.prepare();
                } catch (Exception e) {
                    if (mp != null) { try { mp.release(); } catch (Exception ignored) {} }
                    mp = null;
                }
            }

            if (mp == null) {
                android.content.res.AssetFileDescriptor afd = getResources().openRawResourceFd(R.raw.hanuman_tone);
                if (afd != null) {
                    mp = new MediaPlayer();
                    mp.setAudioAttributes(attrs);
                    mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                    afd.close();
                    mp.prepare();
                }
            }

            if (mp != null) {
                mp.setVolume(1.0f, 1.0f);
                mp.setOnCompletionListener(new ReleasePlayerListener(audioLock));
                mp.start();
            } else if (audioLock != null && audioLock.isHeld()) {
                audioLock.release();
            }
        } catch (Exception ignored) {
            try { if (audioLock != null && audioLock.isHeld()) audioLock.release(); } catch (Exception ignored2) {}
        }
    }

    private void showMessageHeadsUpNotification(String title, String body, int notifId, boolean playHanumanSound) {
        try {
            if (playHanumanSound) {
                // Wake lock screen briefly ONLY for the 1st alert while idle/closed, and ALWAYS play full Jai Hanuman MediaPlayer directly!
                wakeScreenBriefly();
                playHanumanToneDirect();
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) {
                    long[] pat = new long[] { 0, 220, 120, 220 };
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createWaveform(pat, -1));
                    } else {
                        v.vibrate(pat, -1);
                    }
                }
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, notifId, openIntent, pFlags);

            // Always use silent high-priority banner channel so OEM never overrides or cuts off our full MediaPlayer Hanuman Chalisa chant!
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, MSG_OTA_CHANNEL_ID)
                    : new Notification.Builder(this);

            b.setSmallIcon(android.R.drawable.ic_dialog_email)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(!playHanumanSound)
                    .setCategory(Notification.CATEGORY_MESSAGE)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setPriority(playHanumanSound ? Notification.PRIORITY_HIGH : Notification.PRIORITY_LOW);

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                b.setSound(null);
            }

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(notifId, b.build());
        } catch (Exception ignored) {
        }
    }

    private void showHeadsUpNotification(String title, String body, int notifId) {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, notifId, openIntent, pFlags);

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, ALERT_CHANNEL_ID)
                    : new Notification.Builder(this);

            Notification n = b
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(notifId, n);
        } catch (Exception ignored) {
        }
    }
}
