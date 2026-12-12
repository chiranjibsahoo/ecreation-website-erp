import { NextRequest, NextResponse } from 'next/server';
import {
  MESSENGER_SESSION_COOKIE,
  createMessengerToken,
  getAuthenticatedMessengerUser,
  getAuthorizedE2eePassphrase,
  verifyMessengerPassword
} from '@/lib/messenger/messengerAuth';
import {
  findMessengerUserByLoginId,
  getSharedGroupIds,
  listMessengerGroups,
  listMessengerUsers,
  loadMessengerSettings,
  touchMessengerUserPresence,
  updateDeviceReportedVersion,
  upsertMessengerUser,
  usersShareGroup,
  type MessengerGroupRecord,
  type MessengerUserRecord
} from '@/lib/messenger/messengerStore';

function toPublicPeer(u: MessengerUserRecord, sharedGroups?: string[]) {
  const onlineThresholdMs = 35_000;
  const isOnline = u.last_seen_at
    ? Date.now() - new Date(u.last_seen_at).getTime() < onlineThresholdMs
    : false;
  return {
    id: u.id,
    display_name: u.display_name,
    login_id: u.login_id,
    mobile_number: u.mobile_number,
    device_type: u.device_type,
    group_ids: sharedGroups ?? u.group_ids,
    gps_tracking_enabled: Boolean(u.gps_tracking_enabled),
    activity_tracking_enabled: Boolean(u.activity_tracking_enabled),
    approval_status: u.approval_status || 'unlinked',
    bound_device_model: u.bound_device_model || '',
    is_active: u.is_active,
    last_seen_at: u.last_seen_at,
    is_online: isOnline
  };
}

function buildAuthorizedScope(
  me: MessengerUserRecord,
  allUsers: MessengerUserRecord[],
  allGroups: MessengerGroupRecord[]
) {
  const activeGroups = allGroups.filter((g) => g.is_active);
  const activeGroupIdSet = new Set(activeGroups.map((g) => g.id));
  const myGroupIdSet = new Set((me.group_ids || []).filter((gid) => activeGroupIdSet.has(gid)));

  const myGroups = activeGroups
    .filter((g) => myGroupIdSet.has(g.id))
    .map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      is_private: g.is_private,
      member_count: allUsers.filter((u) => u.is_active && (u.group_ids || []).includes(g.id)).length
    }));

  const peers = allUsers
    .filter((u) => u.is_active && u.id !== me.id && usersShareGroup(me, u, activeGroupIdSet))
    .map((u) => toPublicPeer(u, getSharedGroupIds(me, u, activeGroupIdSet)));

  return { myGroups, peers };
}

export async function GET(req: NextRequest) {
  try {
    // Lightweight approval status poll for devices waiting on the Admin Approval screen
    const checkApproval = req.nextUrl.searchParams.get('checkApproval') === '1';
    if (checkApproval) {
      const loginId = (req.nextUrl.searchParams.get('loginId') || '').trim();
      const deviceId = (req.nextUrl.searchParams.get('deviceId') || '').trim();
      if (!loginId || !deviceId) {
        return NextResponse.json({ status: 'unknown' });
      }
      const user = await findMessengerUserByLoginId(loginId);
      if (!user || !user.is_active) {
        return NextResponse.json({ status: 'revoked' });
      }
      if (user.approval_status === 'approved' && user.bound_device_id === deviceId) {
        return NextResponse.json({ status: 'approved' });
      }
      if (user.approval_status === 'rejected') {
        return NextResponse.json({ status: 'rejected' });
      }
      return NextResponse.json({ status: 'pending' });
    }

    const session = await getAuthenticatedMessengerUser();
    const settings = await loadMessengerSettings();
    if (!session) {
      return NextResponse.json(
        {
          authenticated: false,
          settings: {
            app_name: settings.app_name,
            app_version: settings.app_version,
            e2ee_enabled: settings.e2ee_enabled
          }
        },
        { status: 200 }
      );
    }

    const [users, groups] = await Promise.all([listMessengerUsers(), listMessengerGroups()]);
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me || me.approval_status !== 'approved') {
      const res = NextResponse.json(
        {
          authenticated: false,
          error: !me ? 'Account disabled or revoked.' : 'Device approval required by Admin.'
        },
        { status: 401 }
      );
      res.cookies.delete(MESSENGER_SESSION_COOKIE);
      return res;
    }

    await touchMessengerUserPresence(me.id);
    const clientVer = (req.nextUrl.searchParams.get('cv') || '').trim();
    if (clientVer) {
      await updateDeviceReportedVersion(me.id, clientVer).catch(() => {});
    }
    const { myGroups, peers } = buildAuthorizedScope(me, users, groups);

    return NextResponse.json({
      authenticated: true,
      user: toPublicPeer({ ...me, last_seen_at: new Date().toISOString() }),
      groups: myGroups,
      peers,
      settings,
      e2eeKey: settings.e2ee_enabled ? getAuthorizedE2eePassphrase() : ''
    });
  } catch (err) {
    console.error('[GET /api/messenger/auth]', err);
    return NextResponse.json({ error: 'Authentication check failed.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const loginId = String(body.loginId || '').trim();
    const password = String(body.password || '').trim();
    const deviceId = String(body.deviceId || '').trim().slice(0, 120);
    const deviceModel = String(body.deviceModel || 'Unknown Device').trim().slice(0, 120);
    const deviceOs = String(body.deviceOs || 'Unknown OS').trim().slice(0, 100);

    if (!loginId || !password) {
      return NextResponse.json(
        { error: 'Please enter both your authorized Login ID (or mobile number) and password.' },
        { status: 400 }
      );
    }

    if (!deviceId) {
      return NextResponse.json(
        { error: 'Device hardware signature missing. Please refresh the app and try again.' },
        { status: 400 }
      );
    }

    const user = await findMessengerUserByLoginId(loginId);
    if (!user || !user.is_active) {
      return NextResponse.json(
        { error: 'Device not authorized or disabled. Contact Admin.' },
        { status: 401 }
      );
    }

    const valid = verifyMessengerPassword(password, user.password_hash);
    if (!valid) {
      return NextResponse.json(
        { error: 'Invalid credentials. Access denied.' },
        { status: 401 }
      );
    }

    // ==================== ZERO-TRUST 1-TO-1 DEVICE BINDING & ADMIN APPROVAL ====================
    const isExactApprovedDevice =
      user.approval_status === 'approved' &&
      Boolean(user.bound_device_id) &&
      user.bound_device_id === deviceId;

    if (!isExactApprovedDevice) {
      if (user.approval_status === 'rejected' && user.pending_device_id === deviceId) {
        return NextResponse.json(
          {
            authenticated: false,
            rejected: true,
            error: 'This device was rejected by Admin. Access is blocked.'
          },
          { status: 403 }
        );
      }

      // Auto-map incoming device hardware details against this user for Admin Approval
      const alreadyBoundToOther =
        user.approval_status === 'approved' &&
        Boolean(user.bound_device_id) &&
        user.bound_device_id !== deviceId;

      await upsertMessengerUser({
        ...user,
        approval_status: alreadyBoundToOther ? user.approval_status : 'pending',
        pending_device_id: deviceId,
        pending_device_model: deviceModel,
        pending_device_os: deviceOs
      });

      return NextResponse.json(
        {
          authenticated: false,
          pendingApproval: true,
          alreadyBoundToOther,
          deviceId,
          deviceModel,
          deviceOs,
          displayName: user.display_name,
          loginId: user.login_id,
          message: alreadyBoundToOther
            ? `This account is already bound to "${user.bound_device_model || 'another device'}". Your new device (${deviceModel}) has been sent to Admin for transfer approval.`
            : `Device detected (${deviceModel}) and mapped to ${user.display_name}. Waiting for Admin approval to unlock SecureComm.`
        },
        { status: 202 }
      );
    }

    // Exact bound & approved physical device -> Issue HttpOnly session cookie
    await touchMessengerUserPresence(user.id);
    const token = createMessengerToken(user);
    const [settings, users, groups] = await Promise.all([
      loadMessengerSettings(),
      listMessengerUsers(),
      listMessengerGroups()
    ]);

    const { myGroups, peers } = buildAuthorizedScope(user, users, groups);

    const res = NextResponse.json({
      authenticated: true,
      user: toPublicPeer({ ...user, last_seen_at: new Date().toISOString() }),
      groups: myGroups,
      peers,
      settings,
      e2eeKey: settings.e2ee_enabled ? getAuthorizedE2eePassphrase() : ''
    });

    res.cookies.set(MESSENGER_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30
    });

    return res;
  } catch (err) {
    console.error('[POST /api/messenger/auth]', err);
    return NextResponse.json({ error: 'Login failed.' }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.delete(MESSENGER_SESSION_COOKIE);
  return res;
}
