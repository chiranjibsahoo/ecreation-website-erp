import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import {
  listMessengerUsers,
  loadMessengerSettings,
  pollMessengerSignals,
  pushMessengerSignal,
  touchMessengerUserPresence,
  type MessengerSignalRecord
} from '@/lib/messenger/messengerStore';

export async function GET(req: NextRequest) {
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

    const after = req.nextUrl.searchParams.get('after') || undefined;
    await touchMessengerUserPresence(me.id);
    const signals = await pollMessengerSignals(me.id, after);

    const onlineThresholdMs = 35_000;
    const peers = users
      .filter((u) => u.is_active && u.id !== me.id)
      .map((u) => ({
        id: u.id,
        display_name: u.display_name,
        login_id: u.login_id,
        mobile_number: u.mobile_number,
        device_type: u.device_type,
        is_active: u.is_active,
        last_seen_at: u.last_seen_at,
        is_online: u.last_seen_at ? Date.now() - new Date(u.last_seen_at).getTime() < onlineThresholdMs : false
      }));

    return NextResponse.json({ signals, peers, serverTime: new Date().toISOString() });
  } catch (err) {
    console.error('[GET /api/messenger/signal]', err);
    return NextResponse.json({ error: 'Failed to poll signals' }, { status: 500 });
  }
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

    const settings = await loadMessengerSettings();
    const body = await req.json();

    const callMode = (['audio', 'video', 'group'].includes(body.callMode)
      ? body.callMode
      : 'audio') as MessengerSignalRecord['call_mode'];
    const signalType = body.signalType as MessengerSignalRecord['signal_type'];

    if (signalType === 'ring') {
      if (callMode === 'audio' && !settings.allow_audio_call) {
        return NextResponse.json({ error: 'Audio calling is disabled by Admin.' }, { status: 403 });
      }
      if (callMode === 'video' && !settings.allow_video_call) {
        return NextResponse.json({ error: 'Video calling is disabled by Admin.' }, { status: 403 });
      }
    }

    if (signalType === 'merge_invite' && !settings.allow_group_merge) {
      return NextResponse.json({ error: 'Group call merge is disabled by Admin.' }, { status: 403 });
    }

    const sig: MessengerSignalRecord = {
      id: `sig-${crypto.randomUUID()}`,
      call_id: String(body.callId || `call-${crypto.randomUUID()}`),
      room_id: String(body.roomId || 'group:all'),
      from_user_id: me.id,
      from_user_name: me.display_name,
      to_user_id: String(body.toUserId || 'all'),
      signal_type: signalType,
      call_mode: callMode,
      payload: typeof body.payload === 'object' && body.payload !== null ? body.payload : {},
      created_at: new Date().toISOString()
    };

    await touchMessengerUserPresence(me.id);
    const saved = await pushMessengerSignal(sig);

    return NextResponse.json({ signal: saved });
  } catch (err) {
    console.error('[POST /api/messenger/signal]', err);
    return NextResponse.json({ error: 'Failed to dispatch signal' }, { status: 500 });
  }
}
