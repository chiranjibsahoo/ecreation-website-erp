package in.ecreation.messenger;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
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

public class MainActivity extends Activity {
    private static final String APP_URL = "https://ecreation.vercel.app/messenger";
    private static final String APP_VERSION = "1.0.0";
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
                    ? new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO};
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
        public void clearCacheAndReload() {
            activity.runOnUiThread(new ReloadTask(activity));
        }
    }
}
