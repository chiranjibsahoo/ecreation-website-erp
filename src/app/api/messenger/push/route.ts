import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import { listMessengerUsers, savePushSubscription } from '@/lib/messenger/messengerStore';
import { getVapidPublicKey } from '@/lib/messenger/webPushServer';

export async function GET() {
  return NextResponse.json({ publicKey: getVapidPublicKey() });
}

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
    const sub = body.subscription || body;
    const endpoint = String(sub?.endpoint || '').trim();
    const p256dh = String(sub?.keys?.p256dh || '').trim();
    const auth = String(sub?.keys?.auth || '').trim();

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json({ error: 'Invalid push subscription.' }, { status: 400 });
    }

    const id = `push-${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 16)}`;
    await savePushSubscription({
      id,
      user_id: me.id,
      endpoint,
      p256dh,
      auth,
      updated_at: new Date().toISOString()
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[POST /api/messenger/push]', err);
    return NextResponse.json({ error: 'Failed to save push subscription.' }, { status: 500 });
  }
}
