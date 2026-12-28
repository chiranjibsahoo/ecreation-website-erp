package in.ecreation.messenger;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.Process;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;

import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://www.ecreate.in/messenger";
    private static final String APP_VERSION = "1.8.0";
    private static final String CALL_CHANNEL_ID = "ecreation_incoming_calls";
    private static final String GPS_ALERT_CHANNEL_ID = "ecreation_gps_alerts_v2";
    private static final String MSG_CHANNEL_ID = "ecreation_msg_hanuman_v6";
    private static final String MSG_OTA_CHANNEL_ID = "ecreation_msg_hanuman_ota_v7";
    private static final String OTA_TONE_FILE = "hanuman_tone_ota.wav";
    private static final int FILE_CHOOSER_CODE = 2001;
    private static final int PERMISSION_REQUEST_CODE = 2002;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastPlayedToneMs = 0L;
    private MediaPlayer activeGpsPlayer;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();
        if (!requestRequiredPermissions()) {
            requestBatteryExemptionIfNeeded();
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#EFEAE2"));

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                8
        ));
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);

        root.addView(webView);
        root.addView(progressBar);
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setUserAgentString(settings.getUserAgentString() + " EcreationMessengerAPK/" + APP_VERSION);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new MessengerBridge(this), "MessengerBridge");
        webView.setWebViewClient(new MessengerWebViewClient(this));
        webView.setWebChromeClient(new MessengerWebChromeClient(this));
        webView.setDownloadListener(new ApkDownloadListener(this));

        webView.loadUrl(APP_URL);
    }

    private void requestBatteryExemptionIfNeeded() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(intent);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CALL_CHANNEL_ID,
                    "Incoming Calls & Secure Messages",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Instant call ring alerts and private messages from MyChatG");
            channel.enableVibration(true);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);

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
                manager.createNotificationChannel(gpsCh);

                String[] legacyChannels = new String[] {
                        "ecreation_msg_alerts_v2",
                        "ecreation_msg_hanuman_v3",
                        "ecreation_msg_hanuman_v4",
                        "ecreation_msg_hanuman_v5",
                        "ecreation_msg_hanuman_ota_v6"
                };
                for (String oldId : legacyChannels) {
                    try { manager.deleteNotificationChannel(oldId); } catch (Exception ignored) {}
                }

                Uri bundledTone = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.hanuman_tone);
                AudioAttributes notifAttrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();

                NotificationChannel msgCh = new NotificationChannel(
                        MSG_CHANNEL_ID,
                        "MyChatG Jai Hanuman Alerts",
                        NotificationManager.IMPORTANCE_HIGH
                );
                msgCh.setDescription("Instant heads-up message alerts with Jai Jai Hanuman Gosai chant even when locked or closed");
                msgCh.enableVibration(true);
                msgCh.setVibrationPattern(new long[] { 0, 220, 120, 220 });
                msgCh.enableLights(true);
                msgCh.setShowBadge(true);
                msgCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                msgCh.setSound(bundledTone, notifAttrs);
                manager.createNotificationChannel(msgCh);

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
                manager.createNotificationChannel(otaCh);
            }
        }
    }

    private boolean requestRequiredPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            String[] perms = Build.VERSION.SDK_INT >= 33
                    ? new String[]{
                        Manifest.permission.CAMERA,
                        Manifest.permission.RECORD_AUDIO,
                        Manifest.permission.POST_NOTIFICATIONS,
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    }
                    : new String[]{
                        Manifest.permission.CAMERA,
                        Manifest.permission.RECORD_AUDIO,
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    };
            boolean needs = false;
            for (String p : perms) {
                if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) {
                    needs = true;
                    break;
                }
            }
            if (needs) {
                requestPermissions(perms, PERMISSION_REQUEST_CODE);
                return true;
            }
        }
        return false;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQUEST_CODE) {
            requestBatteryExemptionIfNeeded();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_CODE && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    void updateProgress(int p) {
        if (p < 100) {
            progressBar.setVisibility(View.VISIBLE);
            progressBar.setProgress(p);
        } else {
            progressBar.setVisibility(View.GONE);
        }
    }

    boolean openFileChooser(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams params) {
        if (filePathCallback != null) filePathCallback.onReceiveValue(null);
        filePathCallback = cb;
        try {
            startActivityForResult(params.createIntent(), FILE_CHOOSER_CODE);
            return true;
        } catch (Exception e) {
            filePathCallback = null;
            return false;
        }
    }

    void reloadFresh() {
        if (webView != null) {
            webView.clearCache(true);
            webView.reload();
        }
    }

    void stopGpsAlertSound() {
        try {
            if (activeGpsPlayer != null) {
                if (activeGpsPlayer.isPlaying()) activeGpsPlayer.stop();
                activeGpsPlayer.release();
                activeGpsPlayer = null;
            }
        } catch (Exception ignored) {
            activeGpsPlayer = null;
        }
    }

    void playGpsAlertSiren() {
        stopGpsAlertSound();
        try {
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
                    MediaPlayer c = new MediaPlayer();
                    c.setAudioAttributes(alarmAttrs);
                    c.setDataSource(getApplicationContext(), u);
                    c.setLooping(true);
                    c.prepare();
                    mp = c;
                    break;
                } catch (Exception ignored) {
                }
            }
            if (mp == null) {
                android.content.res.AssetFileDescriptor afd = getResources().openRawResourceFd(R.raw.hanuman_tone);
                if (afd != null) {
                    MediaPlayer fb = new MediaPlayer();
                    fb.setAudioAttributes(alarmAttrs);
                    fb.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                    afd.close();
                    fb.setLooping(true);
                    fb.prepare();
                    mp = fb;
                }
            }
            if (mp != null) {
                activeGpsPlayer = mp;
                mp.setVolume(1.0f, 1.0f);
                mp.start();
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                        new StopGpsMediaTask(this, mp),
                        10000L
                );
            }
        } catch (Exception ignored) {
        }
    }

    private static class StopGpsMediaTask implements Runnable {
        private final MainActivity activity;
        private final MediaPlayer ref;
        StopGpsMediaTask(MainActivity a, MediaPlayer m) { this.activity = a; this.ref = m; }
        @Override
        public void run() {
            if (activity.activeGpsPlayer == ref) {
                activity.stopGpsAlertSound();
            }
        }
    }

    void triggerCallNotification(String callerName, String callType) {
        try {
            boolean isGpsAlert = "gps_alert".equalsIgnoreCase(callType);
            if (isGpsAlert) {
                playGpsAlertSiren();
            }

            Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(new long[]{0, 400, 200, 400, 200, 400}, -1));
                } else {
                    vibrator.vibrate(new long[]{0, 400, 200, 400}, -1);
                }
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pending = PendingIntent.getActivity(this, isGpsAlert ? 3030 : 100, openIntent, flags);

            String targetCh = isGpsAlert ? GPS_ALERT_CHANNEL_ID : CALL_CHANNEL_ID;
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, targetCh)
                    : new Notification.Builder(this);

            Notification notif = builder
                    .setSmallIcon(isGpsAlert ? android.R.drawable.ic_dialog_alert : android.R.drawable.sym_call_incoming)
                    .setContentTitle(isGpsAlert ? "GPS Alert Ping from Admin" : "Incoming " + callType + " Call")
                    .setContentText(isGpsAlert ? "Admin requested your live location — tap to confirm" : (callerName + " is calling on MyChatG — Tap to answer"))
                    .setContentIntent(pending)
                    .setAutoCancel(true)
                    .build();

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(isGpsAlert ? 3030 : (int) (System.currentTimeMillis() % 10000), notif);
            }
        } catch (Exception ignored) {
        }
    }

    private static class MainPlayerReleaseListener implements MediaPlayer.OnCompletionListener {
        @Override
        public void onCompletion(MediaPlayer mp) {
            try {
                mp.release();
            } catch (Exception ignored) {
            }
        }
    }

    void playHanumanToneDirect() {
        try {
            long now = System.currentTimeMillis();
            if (now - lastPlayedToneMs < 2500L) return; // Prevent double/echo chime
            lastPlayedToneMs = now;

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

            MediaPlayer mp = null;
            java.io.File otaFile = new java.io.File(getFilesDir(), OTA_TONE_FILE);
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
                mp.setOnCompletionListener(new MainPlayerReleaseListener());
                mp.start();
            }
        } catch (Exception ignored) {
        }
    }

    void markUserActiveInPrefs() {
        try {
            getSharedPreferences("ecreation_sync", MODE_PRIVATE)
                    .edit()
                    .putBoolean("idle_alert_sent", false)
                    .apply();
        } catch (Exception ignored) {
        }
    }

    void triggerMessageNotification(String title, String body, boolean withSound) {
        try {
            long sinceAudio = System.currentTimeMillis() - lastPlayedToneMs;
            boolean alreadyPlayingAudio = sinceAudio >= 0 && sinceAudio < 3000L;
            if (withSound) {
                if (!alreadyPlayingAudio) {
                    playHanumanToneDirect();
                }
                Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (vibrator != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator.vibrate(VibrationEffect.createOneShot(180, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        vibrator.vibrate(180);
                    }
                }
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pending = PendingIntent.getActivity(this, 101, openIntent, flags);

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, MSG_OTA_CHANNEL_ID)
                    : new Notification.Builder(this);

            Notification notif = builder
                    .setSmallIcon(android.R.drawable.ic_dialog_email)
                    .setContentTitle(title != null && title.length() > 0 ? title : "MyChatG")
                    .setContentText(body != null && body.length() > 0 ? body : "New encrypted message received")
                    .setContentIntent(pending)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(!withSound)
                    .setCategory(Notification.CATEGORY_MESSAGE)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setPriority(withSound ? Notification.PRIORITY_HIGH : Notification.PRIORITY_LOW)
                    .build();

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(2026, notif);
            }
        } catch (Exception ignored) {
        }
    }

    private static class MessengerWebViewClient extends WebViewClient {
        private final MainActivity activity;

        MessengerWebViewClient(MainActivity a) {
            this.activity = a;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String urlStr = uri != null ? uri.toString() : "";
            String host = uri != null && uri.getHost() != null ? uri.getHost() : "";
            // Always open APK installers & /downloads/ in external system browser/downloader
            boolean isDownload = urlStr.toLowerCase().contains(".apk") || urlStr.contains("/downloads/");
            if (!isDownload && (host.contains("ecreate.in") || host.contains("ecreation.vercel.app") || host.contains("ecreation.in"))) {
                return false;
            }
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            try {
                CookieManager.getInstance().flush();
                activity.startBackgroundService();
            } catch (Exception ignored) {
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                String html = "<html><body style='font-family:sans-serif;background:#EFEAE2;color:#111B21;text-align:center;padding:56px 24px;'>"
                        + "<div style='display:inline-block;padding:14px 20px;border-radius:16px;background:#075E54;color:#FFF;font-weight:900;font-size:18px;margin-bottom:16px;'>MyChatG</div>"
                        + "<h2>Offline Mode Active</h2>"
                        + "<p style='color:#54656F;font-size:14px;'>No internet connection right now. Reconnect Wi-Fi or Mobile Data and tap Retry to sync offline messages.</p>"
                        + "<button onclick=\"window.location.href='" + APP_URL + "'\" style='margin-top:20px;padding:12px 28px;border:none;border-radius:12px;background:#00A884;color:#FFF;font-weight:700;font-size:14px;'>Reconnect &amp; Sync</button>"
                        + "</body></html>";
                view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            }
        }
    }

    private static class MessengerWebChromeClient extends WebChromeClient {
        private final MainActivity activity;

        MessengerWebChromeClient(MainActivity a) {
            this.activity = a;
        }

        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            activity.updateProgress(newProgress);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            return activity.openFileChooser(callback, params);
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            request.grant(request.getResources());
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            callback.invoke(origin, true, false);
        }
    }

    boolean hasUsageStatsAccess() {
        return UsageTracker.hasUsageStatsAccess(this);
    }

    void openUsageStatsSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    boolean hasBackgroundLocationAccess() {
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                return checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
            } catch (Exception e) {
                return false;
            }
        }
        return true;
    }

    boolean isBatteryExempt() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
            } catch (Exception ignored) {
            }
        }
        return true;
    }

    boolean areSystemNotificationsEnabled() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                return nm == null || nm.areNotificationsEnabled();
            } catch (Exception ignored) {
            }
        }
        return true;
    }

    void openAppLocationSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    int getBatteryPercent() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            }
        } catch (Exception ignored) {
        }
        return -1;
    }

    private static String mapPackageToFriendlyName(String pkg) {
        if (pkg == null) return null;
        String p = pkg.toLowerCase();
        if (p.contains("instagram")) return "Instagram";
        if (p.contains("youtube")) return "YouTube";
        if (p.contains("facebook.katana") || p.contains("facebook.lite") || p.contains("facebook.orca")) return "Facebook";
        if (p.contains("whatsapp")) return "WhatsApp";
        if (p.contains("snapchat")) return "Snapchat";
        if (p.contains("telegram")) return "Telegram";
        if (p.contains("twitter") || p.equals("com.x.android")) return "X (Twitter)";
        if (p.contains("chrome")) return "Chrome";
        if (p.contains("musically") || p.contains("tiktok")) return "TikTok";
        if (p.contains("moj") || p.contains("sharechat")) return "Moj / ShareChat";
        if (p.contains("josh")) return "Josh";
        if (p.contains("netflix")) return "Netflix";
        if (p.contains("hotstar") || p.contains("jio.media")) return "Hotstar / JioCinema";
        if (p.contains("in.ecreation.messenger")) return "MyChatG";
        if (p.contains("pubg") || p.contains("bgmi")) return "BGMI / PUBG";
        if (p.contains("freefire")) return "Free Fire";
        if (p.contains("roblox")) return "Roblox";
        if (p.contains("supercell")) return "Supercell Games";
        if (p.contains("discord")) return "Discord";
        if (p.contains("reddit")) return "Reddit";
        if (p.contains("pinterest")) return "Pinterest";
        if (p.contains("spotify")) return "Spotify";
        if (p.contains("amazon.avod") || p.contains("primevideo")) return "Prime Video";
        if (p.contains("phonepe")) return "PhonePe";
        if (p.contains("paytm")) return "Paytm";
        if (p.contains("paisa") || p.contains("nbu.paisa")) return "Google Pay";
        if (p.contains("flipkart")) return "Flipkart";
        if (p.contains("amazon.mshop")) return "Amazon Shopping";
        if (p.contains("meesho")) return "Meesho";
        if (p.contains("swiggy")) return "Swiggy";
        if (p.contains("zomato")) return "Zomato";
        if (p.contains("mxtech.videoplayer")) return "MX Player";
        if (p.contains("ludo")) return "Ludo King";
        if (p.contains("subwaysurf")) return "Subway Surfers";
        if (p.contains("canva")) return "Canva";
        if (p.contains("lemon.lvoverseas") || p.contains("capcut")) return "CapCut";
        if (p.contains("google.android.gm")) return "Gmail";
        if (p.contains("apps.maps")) return "Google Maps";
        if (p.contains("android.vending")) return "Play Store";
        if (p.contains("gallery") || p.contains("apps.photos")) return "Photos / Gallery";
        if (p.contains("camera")) return "Camera";
        if (p.contains("dialer") || p.contains("telecom")) return "Phone / Calls";
        if (p.contains("messaging") || p.contains("mms")) return "Messages";
        if (p.contains("android.settings")) return "Phone Settings";
        if (p.contains("googlequicksearchbox")) return "Google Search";
        return null;
    }

    private String resolveRealAppLabel(String pkg) {
        String known = mapPackageToFriendlyName(pkg);
        if (known != null) return known;
        if (pkg == null) return "Unknown App";
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            CharSequence label = pm.getApplicationLabel(info);
            if (label != null && label.length() > 0) {
                String clean = label.toString().replace("\"", "").trim();
                if (clean.length() > 0) return clean;
            }
        } catch (Exception ignored) {
        }
        // Fallback: readable tail of package name (e.g. com.example.myapp -> Myapp)
        int dot = pkg.lastIndexOf('.');
        String tail = dot >= 0 && dot + 1 < pkg.length() ? pkg.substring(dot + 1) : pkg;
        if (tail.length() == 0) return pkg;
        return tail.substring(0, 1).toUpperCase() + tail.substring(1);
    }

    private static boolean isSystemNoisePkg(String pkg) {
        if (pkg == null || pkg.length() == 0) return true;
        String p = pkg.toLowerCase();
        return p.contains("launcher")
                || p.equals("com.android.systemui")
                || p.equals("android")
                || p.contains("inputmethod")
                || p.contains("permissioncontroller");
    }

    String collectDailySocialUsageJson() {
        return UsageTracker.collectDailySocialUsageJson(this, true);
    }

    String getDeviceInfoJson() {
        try {
            String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
            if (androidId == null || androidId.length() == 0) {
                androidId = "android-" + Build.BOARD + "-" + Build.MODEL;
            }
            String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER : "Android";
            String model = Build.MODEL != null ? Build.MODEL : "Phone";
            String fullModel = (manufacturer + " " + model).replace("\"", "");
            String os = ("Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")").replace("\"", "");
            return "{\"deviceId\":\"apk-" + androidId.replace("\"", "")
                    + "\",\"deviceModel\":\"" + fullModel
                    + "\",\"deviceOs\":\"" + os
                    + "\",\"platform\":\"Android APK\"}";
        } catch (Exception e) {
            return "{\"deviceId\":\"apk-unknown\",\"deviceModel\":\"Android Device\",\"deviceOs\":\"Android\",\"platform\":\"Android APK\"}";
        }
    }

    private static class ApkDownloadListener implements DownloadListener {
        private final MainActivity activity;

        ApkDownloadListener(MainActivity a) {
            this.activity = a;
        }

        @Override
        public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(i);
            } catch (Exception ignored) {
            }
        }
    }

    private static class ReloadTask implements Runnable {
        private final MainActivity activity;

        ReloadTask(MainActivity a) {
            this.activity = a;
        }

        @Override
        public void run() {
            activity.reloadFresh();
        }
    }

    private static class MessengerBridge {
        private final MainActivity activity;

        MessengerBridge(MainActivity a) {
            this.activity = a;
        }

        @JavascriptInterface
        public String getAppVersion() {
            return APP_VERSION;
        }

        @JavascriptInterface
        public void notifyIncomingCall(String callerName, String callType) {
            activity.triggerCallNotification(callerName, callType);
        }

        @JavascriptInterface
        public void stopGpsAlert() {
            activity.stopGpsAlertSound();
        }

        @JavascriptInterface
        public void notifyNewMessage(String title, String body) {
            activity.triggerMessageNotification(title, body, false);
        }

        @JavascriptInterface
        public void notifyNewMessageEx(String title, String body, boolean withSound) {
            activity.triggerMessageNotification(title, body, withSound);
        }

        @JavascriptInterface
        public void markUserActive() {
            activity.markUserActiveInPrefs();
        }

        @JavascriptInterface
        public void playHanumanTone() {
            activity.playHanumanToneDirect();
        }

        @JavascriptInterface
        public void clearCacheAndReload() {
            activity.runOnUiThread(new ReloadTask(activity));
        }

        @JavascriptInterface
        public boolean hasUsageStatsPermission() {
            return activity.hasUsageStatsAccess();
        }

        @JavascriptInterface
        public void openUsageAccessSettings() {
            activity.openUsageStatsSettings();
        }

        @JavascriptInterface
        public boolean hasBackgroundLocationPermission() {
            return activity.hasBackgroundLocationAccess();
        }

        @JavascriptInterface
        public void openBackgroundLocationSettings() {
            activity.openAppLocationSettings();
        }

        @JavascriptInterface
        public boolean isBatteryOptimizationIgnored() {
            return activity.isBatteryExempt();
        }

        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            activity.requestBatteryExemptionIfNeeded();
        }

        @JavascriptInterface
        public boolean areNotificationsEnabled() {
            return activity.areSystemNotificationsEnabled();
        }

        @JavascriptInterface
        public String getDailySocialUsageJson() {
            return activity.collectDailySocialUsageJson();
        }

        @JavascriptInterface
        public int getBatteryPercent() {
            return activity.getBatteryPercent();
        }

        @JavascriptInterface
        public String getDeviceInfoJson() {
            return activity.getDeviceInfoJson();
        }

        @JavascriptInterface
        public void startBackgroundSync() {
            activity.startBackgroundService();
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(i);
            } catch (Exception ignored) {
            }
        }
    }

    void startBackgroundService() {
        try {
            CookieManager.getInstance().flush();
            String cookie = CookieManager.getInstance().getCookie("https://www.ecreate.in");
            if (cookie == null || (!cookie.contains("ecreation_msg_token") && !cookie.contains("ecreation_messenger_session"))) return;
            getSharedPreferences("ecreation_sync", MODE_PRIVATE)
                    .edit()
                    .putString("session_cookie", cookie)
                    .apply();
            SyncAlarmReceiver.scheduleNextAlarm(this);
            Intent svc = new Intent(this, BackgroundSyncService.class);
            svc.putExtra("cookie", cookie);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        markUserActiveInPrefs();
        startBackgroundService();
    }

    @Override
    protected void onPause() {
        super.onPause();
        startBackgroundService();
    }
}
