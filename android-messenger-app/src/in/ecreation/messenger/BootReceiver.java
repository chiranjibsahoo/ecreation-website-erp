package in.ecreation.messenger;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            return;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences("ecreation_sync", Context.MODE_PRIVATE);
            String cookie = prefs.getString("session_cookie", "");
            if (cookie != null && (cookie.contains("ecreation_msg_token") || cookie.contains("ecreation_messenger_session"))) {
                SyncAlarmReceiver.scheduleNextAlarm(context);
                Intent svc = new Intent(context, BackgroundSyncService.class);
                svc.putExtra("cookie", cookie);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(svc);
                } else {
                    context.startService(svc);
                }
            }
        } catch (Exception ignored) {
        }
    }
}
