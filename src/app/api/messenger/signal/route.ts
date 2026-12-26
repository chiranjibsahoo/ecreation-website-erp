import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import {
  getSharedGroupIds,
  getUnreadCountsAndMarkDelivered,
  listMessengerGroups,
  listMessengerUsers,
  loadMessengerSettings,
  pollMessengerSignals,
  pushMessengerSignal,
  touchMessengerUserPresence,
  updateDeviceReportedVersion,
  usersShareGroup,
  type MessengerSignalRecord
} from '@/lib/messenger/messengerStore';
import { sendPushToUsers } from '@/lib/messenger/webPushServer';
import { isKovaActiveNow } from '@/lib/messenger/kovaEngine';
import { getKovaDeviceConfig, loadKovaGlobalSettings } from '@/lib/messenger/kovaStore';

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthenticatedMessengerUser();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [users, groups] = await Promise.all([listMessengerUsers(), listMessengerGroups()]);
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return NextResponse.json({ error: 'Device revoked' }, { status: 401 });
    }

    const activeGroups = groups.filter((g) => g.is_active);
    const activeGroupIds = new Set(activeGroups.map((g) => g.id));
    const myGroupTargets = (me.group_ids || [])
      .filter((gid) => activeGroupIds.has(gid))
      .map((gid) => `grp:${gid}`);

    const after = req.nextUrl.searchParams.get('after') || undefined;
    const clientVersion = req.nextUrl.searchParams.get('cv') || '';
    await touchMessengerUserPresence(me.id);
    if (clientVersion) {
      await updateDeviceReportedVersion(me.id, clientVersion).catch(() => {});
    }

    // Poll ONLY direct signals to `me.id` OR group signals to groups `me` belongs to
    const signals = await pollMessengerSignals(me.id, myGroupTargets, after);

    const onlineThresholdMs = 90_000;
    const peers = users
      .filter((u) => u.is_active && u.id !== me.id && usersShareGroup(me, u, activeGroupIds))
      .map((u) => ({
        id: u.id,
        display_name: u.display_name,
        login_id: u.login_id,
        mobile_number: u.mobile_number,
        device_type: u.device_type,
        group_ids: getSharedGroupIds(me, u, activeGroupIds),
        is_active: u.is_active,
        last_seen_at: u.last_seen_at,
        is_online: u.last_seen_at ? Date.now() - new Date(u.last_seen_at).getTime() < onlineThresholdMs : false
      }));

    const myGroups = activeGroups
      .filter((g) => (me.group_ids || []).includes(g.id))
      .map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        is_private: g.is_private,
        member_count: users.filter((u) => u.is_active && (u.group_ids || []).includes(g.id)).length
      }));

    // Auto-mark incoming messages as Delivered & return lightweight unread counts + latest sender info
    const allowedRoomIds = [
      ...myGroups.map((g) => `grp:${g.id}`),
      ...peers.map((p) => `dm:${[me.id, p.id].sort().join(':')}`)
    ];
    const [{ counts: unreadCounts, latestUnread }, kovaCfg, kovaGlobal] = await Promise.all([
      getUnreadCountsAndMarkDelivered(me.id, allowedRoomIds),
      getKovaDeviceConfig(me.id),
      loadKovaGlobalSettings()
    ]);

    const kovaEffective = isKovaActiveNow(kovaCfg, kovaGlobal);

    return NextResponse.json({
      signals,
      peers,
      groups: myGroups,
      unreadCounts,
      latestUnread,
      kovaHint: {
        assigned: Boolean(kovaCfg.assignedByAdmin),
        active: kovaEffective.allowed,
        locked: Boolean(kovaCfg.killSwitchLocked),
        updatedAt: kovaCfg.updatedAt || kovaGlobal.updatedAt || ''
      },
      serverTime: new Date().toISOString()
    });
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

    const [users, groups, settings] = await Promise.all([
      listMessengerUsers(),
      listMessengerGroups(),
      loadMessengerSettings()
    ]);
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return NextResponse.json({ error: 'Device revoked' }, { status: 401 });
    }

    const activeGroupIds = new Set(groups.filter((g) => g.is_active).map((g) => g.id));
    const body = await req.json();

    const toUserId = String(body.toUserId || '').trim();
    const roomId = String(body.roomId || '').trim();

    // Strict Group Privatization on Call Signaling
    if (toUserId.startsWith('grp:')) {
      const targetGroupId = toUserId.slice(4);
      if (!activeGroupIds.has(targetGroupId) || !(me.group_ids || []).includes(targetGroupId)) {
        return NextResponse.json({ error: 'Access denied to call this private group.' }, { status: 403 });
      }
    } else if (toUserId) {
      const targetUser = users.find((u) => u.id === toUserId && u.is_active);
      if (!targetUser || !usersShareGroup(me, targetUser, activeGroupIds)) {
        return NextResponse.json(
          { error: 'Access denied: target device is outside your private group.' },
          { status: 403 }
        );
      }
    } else {
      return NextResponse.json({ error: 'Missing call target.' }, { status: 400 });
    }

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
      room_id: roomId || toUserId,
      from_user_id: me.id,
      from_user_name: me.display_name,
      to_user_id: toUserId,
      signal_type: signalType,
      call_mode: callMode,
      payload: typeof body.payload === 'object' && body.payload !== null ? body.payload : {},
      created_at: new Date().toISOString()
    };

    await touchMessengerUserPresence(me.id);
    const saved = await pushMessengerSignal(sig);

    // Send high-priority lock-screen Web Push alert on incoming call / merge invite
    if (signalType === 'ring' || signalType === 'merge_invite') {
      const callTargets: string[] = [];
      if (toUserId.startsWith('grp:')) {
        const gid = toUserId.slice(4);
        for (const u of users) {
          if (u.is_active && u.id !== me.id && (u.group_ids || []).includes(gid)) {
            callTargets.push(u.id);
          }
        }
      } else {
        callTargets.push(toUserId);
      }
      if (callTargets.length > 0) {
        await sendPushToUsers(callTargets, {
          title: `Incoming ${callMode.toUpperCase()} Call`,
          body: `${me.display_name} is calling on SecureComm — tap to answer!`,
          url: '/messenger',
          tag: `call-${sig.call_id}`
        });
      }
    }

    return NextResponse.json({ signal: saved });
  } catch (err) {
    console.error('[POST /api/messenger/signal]', err);
    return NextResponse.json({ error: 'Failed to dispatch signal' }, { status: 500 });
  }
}
