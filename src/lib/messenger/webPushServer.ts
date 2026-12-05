import * as webpush from 'web-push';
import {
  deletePushSubscriptionByEndpoint,
  listPushSubscriptionsForUsers
} from '@/lib/messenger/messengerStore';

const FALLBACK_VAPID_PUBLIC =
  'BLnbew10ScUu3ojw4o7TOms02lZDkT-Jt40kixCmDtnpKb_XQODeC0bOSNcPBVgqvnxdQNJ_fo5nq48JpRrx8gQ';
const FALLBACK_VAPID_PRIVATE = 'ayGsZBpWCLMer_tpc9ufIz4Rx1sqTwnE5dj1U9RNVpI';

export function getVapidPublicKey(): string {
  return process.env.VAPID_PUBLIC_KEY || FALLBACK_VAPID_PUBLIC;
}

function configureWebPush() {
  const pub = process.env.VAPID_PUBLIC_KEY || FALLBACK_VAPID_PUBLIC;
  const priv = process.env.VAPID_PRIVATE_KEY || FALLBACK_VAPID_PRIVATE;
  webpush.setVapidDetails('mailto:contact@ecreation.in', pub, priv);
}

/**
 * Send background / lock-screen push notifications to all subscribed devices
 * of the target user IDs (iPhone Home-Screen PWA, Android PWA & Desktop).
 * Never sends decrypted message body through Apple/Google push relays (E2EE safe).
 */
export async function sendPushToUsers(
  recipientUserIds: string[],
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<void> {
  if (!recipientUserIds || recipientUserIds.length === 0) return;

  try {
    configureWebPush();
    const subs = await listPushSubscriptionsForUsers(recipientUserIds);
    if (subs.length === 0) return;

    const jsonPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/messenger',
      tag: payload.tag || 'ecreation-msg'
    });

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            jsonPayload,
            { TTL: 3600 }
          );
        } catch (err: unknown) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await deletePushSubscriptionByEndpoint(sub.endpoint);
          }
        }
      })
    );
  } catch (err) {
    console.error('[sendPushToUsers]', err);
  }
}
