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

  // Strict Group Privatization: only expose peers who share at least one active group with `me`
  const peers = allUsers
    .filter((u) => u.is_active && u.id !== me.id && usersShareGroup(me, u, activeGroupIdSet))
    .map((u) => toPublicPeer(u, getSharedGroupIds(me, u, activeGroupIdSet)));

  return { myGroups, peers };
}

export async function GET() {
  try {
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
    if (!me) {
      const res = NextResponse.json({ authenticated: false, error: 'Account disabled or revoked.' }, { status: 401 });
      res.cookies.delete(MESSENGER_SESSION_COOKIE);
      return res;
    }

    await touchMessengerUserPresence(me.id);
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

    if (!loginId || !password) {
      return NextResponse.json(
        { error: 'Please enter both your authorized Login ID (or mobile number) and password.' },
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
