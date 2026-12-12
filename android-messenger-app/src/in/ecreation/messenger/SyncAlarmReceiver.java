package in.ecreation.messenger;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Wakes BackgroundSyncService even during Android Doze / locked-screen sleep
 * so new SecureComm messages trigger top heads-up notifications & devotional tone.
 */
public class SyncAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            Intent svc = new Intent(context, BackgroundSyncService.class);
            svc.putExtra("action", "poll_now");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc);
            } else {
                context.startService(svc);
            }
        } catch (Exception ignored) {
        }
    }
}
