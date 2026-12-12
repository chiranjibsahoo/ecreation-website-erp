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
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Process;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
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
    private static final String APP_URL = "https://ecreation.vercel.app/messenger";
    private static final String APP_VERSION = "1.5.3";
    private static final String CALL_CHANNEL_ID = "ecreation_incoming_calls";
    private static final int FILE_CHOOSER_CODE = 2001;
    private static final int PERMISSION_REQUEST_CODE = 2002;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();
        requestRequiredPermissions();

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
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " EcreationMessengerAPK/" + APP_VERSION);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new MessengerBridge(this), "MessengerBridge");
        webView.setWebViewClient(new MessengerWebViewClient(this));
        webView.setWebChromeClient(new MessengerWebChromeClient(this));

        webView.loadUrl(APP_URL);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CALL_CHANNEL_ID,
                    "Incoming Calls & Secure Messages",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Instant call ring alerts and private messages from Ecreation SecureComm");
            channel.enableVibration(true);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void requestRequiredPermissions() {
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
            }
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

    void triggerCallNotification(String callerName, String callType) {
        try {
            Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(new long[]{0, 400, 200, 400}, -1));
                } else {
                    vibrator.vibrate(new long[]{0, 400, 200, 400}, -1);
                }
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pending = PendingIntent.getActivity(this, 100, openIntent, flags);

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, CALL_CHANNEL_ID)
                    : new Notification.Builder(this);

            Notification notif = builder
                    .setSmallIcon(android.R.drawable.sym_call_incoming)
                    .setContentTitle("Incoming " + callType + " Call")
                    .setContentText(callerName + " is calling on Ecreation SecureComm — Tap to answer")
                    .setContentIntent(pending)
                    .setAutoCancel(true)
                    .build();

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify((int) (System.currentTimeMillis() % 10000), notif);
            }
        } catch (Exception ignored) {
        }
    }

    void triggerMessageNotification(String title, String body) {
        try {
            Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(180, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    vibrator.vibrate(180);
                }
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pending = PendingIntent.getActivity(this, 101, openIntent, flags);

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, CALL_CHANNEL_ID)
                    : new Notification.Builder(this);

            Notification notif = builder
                    .setSmallIcon(android.R.drawable.ic_dialog_email)
                    .setContentTitle(title != null && title.length() > 0 ? title : "Ecreation SecureComm")
                    .setContentText(body != null && body.length() > 0 ? body : "New encrypted message received")
                    .setContentIntent(pending)
                    .setAutoCancel(true)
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
            String host = uri.getHost() != null ? uri.getHost() : "";
            if (host.contains("ecreation.vercel.app") || host.contains("ecreation.in")) {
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
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                String html = "<html><body style='font-family:sans-serif;background:#EFEAE2;color:#111B21;text-align:center;padding:56px 24px;'>"
                        + "<div style='display:inline-block;padding:14px 20px;border-radius:16px;background:#075E54;color:#FFF;font-weight:900;font-size:18px;margin-bottom:16px;'>SecureComm</div>"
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
        try {
            AppOpsManager appOps = (AppOpsManager) getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return false;
            int mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getPackageName());
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) {
            return false;
        }
    }

    void openUsageStatsSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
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
        if (p.contains("in.ecreation.messenger")) return "SecureComm";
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
        try {
            if (!hasUsageStatsAccess()) {
                return "{\"permissionRequired\":true,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
            }
            UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
            if (usm == null) {
                return "{\"permissionRequired\":false,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
            }

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, 0);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            long start = cal.getTimeInMillis();
            long end = System.currentTimeMillis();

            Map<String, Long> totalsMs = new HashMap<String, Long>();
            Map<Integer, Map<String, Long>> hourlyMs = new HashMap<Integer, Map<String, Long>>();
            Map<String, Integer> firstOpenMin = new HashMap<String, Integer>();
            Map<String, Integer> lastCloseMin = new HashMap<String, Integer>();
            String latestForegroundApp = "SecureComm";
            long grandTotalMs = 0L;

            // 1. Prefer exact UsageEvents (gives exact hour-by-hour per-app sessions + open/close times!)
            UsageEvents events = usm.queryEvents(start, end);
            if (events != null) {
                UsageEvents.Event ev = new UsageEvents.Event();
                Map<String, Long> activeStart = new HashMap<String, Long>();
                Calendar tmpCal = Calendar.getInstance();
                while (events.hasNextEvent()) {
                    events.getNextEvent(ev);
                    String pkg = ev.getPackageName();
                    if (isSystemNoisePkg(pkg)) continue;
                    int type = ev.getEventType();
                    if (type == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                        activeStart.put(pkg, ev.getTimeStamp());
                        String fgLabel = resolveRealAppLabel(pkg);
                        latestForegroundApp = fgLabel;
                        tmpCal.setTimeInMillis(ev.getTimeStamp());
                        int oMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                        Integer prevFo = firstOpenMin.get(fgLabel);
                        if (prevFo == null || oMin < prevFo) {
                            firstOpenMin.put(fgLabel, oMin);
                        }
                    } else if (type == UsageEvents.Event.MOVE_TO_BACKGROUND) {
                        Long sTs = activeStart.remove(pkg);
                        if (sTs != null && ev.getTimeStamp() > sTs) {
                            long dur = ev.getTimeStamp() - sTs;
                            if (dur >= 5000L && dur <= 14400000L) {
                                String label = resolveRealAppLabel(pkg);
                                grandTotalMs += dur;
                                Long prev = totalsMs.get(label);
                                totalsMs.put(label, (prev == null ? 0L : prev) + dur);

                                tmpCal.setTimeInMillis(ev.getTimeStamp());
                                int cMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                                Integer prevLc = lastCloseMin.get(label);
                                if (prevLc == null || cMin > prevLc) {
                                    lastCloseMin.put(label, cMin);
                                }

                                tmpCal.setTimeInMillis(sTs);
                                int hr = tmpCal.get(Calendar.HOUR_OF_DAY);
                                Map<String, Long> hrMap = hourlyMs.get(hr);
                                if (hrMap == null) {
                                    hrMap = new HashMap<String, Long>();
                                    hourlyMs.put(hr, hrMap);
                                }
                                Long hrPrev = hrMap.get(label);
                                hrMap.put(label, (hrPrev == null ? 0L : hrPrev) + dur);
                            }
                        }
                    }
                }
                // Count currently-open foreground app(s) (e.g. SecureComm right now!) so they are never missed
                Calendar nowCal = Calendar.getInstance();
                int nowMinOfDay = nowCal.get(Calendar.HOUR_OF_DAY) * 60 + nowCal.get(Calendar.MINUTE);
                for (Map.Entry<String, Long> activeEntry : activeStart.entrySet()) {
                    long sTs = activeEntry.getValue();
                    if (end > sTs) {
                        long dur = end - sTs;
                        if (dur >= 5000L && dur <= 14400000L) {
                            String label = resolveRealAppLabel(activeEntry.getKey());
                            grandTotalMs += dur;
                            Long prev = totalsMs.get(label);
                            totalsMs.put(label, (prev == null ? 0L : prev) + dur);
                            lastCloseMin.put(label, nowMinOfDay);

                            tmpCal.setTimeInMillis(sTs);
                            int hr = tmpCal.get(Calendar.HOUR_OF_DAY);
                            Map<String, Long> hrMap = hourlyMs.get(hr);
                            if (hrMap == null) {
                                hrMap = new HashMap<String, Long>();
                                hourlyMs.put(hr, hrMap);
                            }
                            Long hrPrev = hrMap.get(label);
                            hrMap.put(label, (hrPrev == null ? 0L : hrPrev) + dur);
                        }
                    }
                }
            }

            // Always ensure SecureComm is counted for at least 1 min when opened
            Calendar curCal = Calendar.getInstance();
            int curMinOfDay = curCal.get(Calendar.HOUR_OF_DAY) * 60 + curCal.get(Calendar.MINUTE);
            if (!totalsMs.containsKey("SecureComm")) {
                totalsMs.put("SecureComm", 60000L);
                grandTotalMs += 60000L;
                if (!firstOpenMin.containsKey("SecureComm")) firstOpenMin.put("SecureComm", Math.max(0, curMinOfDay - 1));
                lastCloseMin.put("SecureComm", curMinOfDay);
            }

            // 2. Fallback to daily aggregates if UsageEvents yielded nothing
            if (totalsMs.size() <= 1) {
                List<UsageStats> stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end);
                if (stats != null) {
                    for (UsageStats s : stats) {
                        long fg = s.getTotalTimeInForeground();
                        if (fg < 20000L) continue;
                        String pkg = s.getPackageName();
                        if (isSystemNoisePkg(pkg)) continue;
                        grandTotalMs += fg;
                        String label = resolveRealAppLabel(pkg);
                        Long prev = totalsMs.get(label);
                        totalsMs.put(label, (prev == null ? 0L : prev) + fg);
                        if (s.getLastTimeUsed() > start) {
                            Calendar lc = Calendar.getInstance();
                            lc.setTimeInMillis(s.getLastTimeUsed());
                            int cMin = lc.get(Calendar.HOUR_OF_DAY) * 60 + lc.get(Calendar.MINUTE);
                            int oMin = Math.max(0, cMin - (int) Math.max(1L, Math.round(fg / 60000.0)));
                            if (!firstOpenMin.containsKey(label)) firstOpenMin.put(label, oMin);
                            lastCloseMin.put(label, cMin);
                        }
                    }
                }
            }

            StringBuilder sb = new StringBuilder();
            sb.append("{\"permissionRequired\":false,\"totalScreenMinutes\":");
            sb.append(Math.max(1, Math.round(grandTotalMs / 60000.0)));
            sb.append(",\"currentApp\":\"").append(latestForegroundApp.replace("\"", "")).append("\"");
            sb.append(",\"appBreakdown\":{");
            boolean first = true;
            for (Map.Entry<String, Long> entry : totalsMs.entrySet()) {
                long msVal = entry.getValue();
                long mins = msVal >= 20000L ? Math.max(1L, Math.round(msVal / 60000.0)) : 0L;
                if (mins <= 0) continue;
                if (!first) sb.append(",");
                first = false;
                sb.append("\"").append(entry.getKey().replace("\"", "")).append("\":").append(mins);
            }
            sb.append("},\"appTimings\":{");
            boolean firstTiming = true;
            for (Map.Entry<String, Long> entry : totalsMs.entrySet()) {
                String k = entry.getKey();
                Integer fo = firstOpenMin.get(k);
                Integer lc = lastCloseMin.get(k);
                if (fo == null && lc == null) continue;
                int oVal = fo != null ? fo : lc;
                int cVal = lc != null ? lc : fo;
                if (!firstTiming) sb.append(",");
                firstTiming = false;
                sb.append("\"").append(k.replace("\"", "")).append("\":{\"openMin\":").append(oVal).append(",\"closeMin\":").append(cVal).append("}");
            }
            sb.append("},\"hourlyBreakdown\":{");
            boolean firstHr = true;
            for (Map.Entry<Integer, Map<String, Long>> hrEntry : hourlyMs.entrySet()) {
                StringBuilder hrSb = new StringBuilder();
                boolean firstApp = true;
                for (Map.Entry<String, Long> appEntry : hrEntry.getValue().entrySet()) {
                    long mins = Math.round(appEntry.getValue() / 60000.0);
                    if (mins <= 0) continue;
                    if (!firstApp) hrSb.append(",");
                    firstApp = false;
                    hrSb.append("\"").append(appEntry.getKey().replace("\"", "")).append("\":").append(mins);
                }
                if (firstApp) continue;
                if (!firstHr) sb.append(",");
                firstHr = false;
                sb.append("\"").append(hrEntry.getKey()).append("\":{").append(hrSb.toString()).append("}");
            }
            sb.append("}}");
            return sb.toString();
        } catch (Exception e) {
            return "{\"permissionRequired\":false,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
        }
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
        public void notifyNewMessage(String title, String body) {
            activity.triggerMessageNotification(title, body);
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
    }

    void startBackgroundService() {
        try {
            String cookie = CookieManager.getInstance().getCookie("https://ecreation.vercel.app");
            if (cookie == null || !cookie.contains("ecreation_messenger_session")) return;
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
    protected void onPause() {
        super.onPause();
        startBackgroundService();
    }
}
