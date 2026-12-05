import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';
import { hashMessengerPassword } from '@/lib/messenger/messengerAuth';
import {
  MESSENGER_APK_PATH,
  MESSENGER_MANIFEST_PATH,
  deleteMessengerUser,
  listMessengerUsers,
  loadMessengerSettings,
  saveMessengerSettings,
  upsertMessengerUser,
  type DeviceType,
  type MessengerUserRecord
} from '@/lib/messenger/messengerStore';

async function requireAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token).valid;
}

function sanitizeAdminUser(u: MessengerUserRecord) {
  const onlineThresholdMs = 35_000;
  return {
    id: u.id,
    display_name: u.display_name,
    login_id: u.login_id,
    mobile_number: u.mobile_number,
    device_type: u.device_type,
    is_active: u.is_active,
    last_seen_at: u.last_seen_at,
    is_online: u.last_seen_at ? Date.now() - new Date(u.last_seen_at).getTime() < onlineThresholdMs : false,
    created_at: u.created_at,
    updated_at: u.updated_at
  };
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const [users, settings] = await Promise.all([listMessengerUsers(), loadMessengerSettings()]);
    const sanitized = users.map(sanitizeAdminUser);
    return NextResponse.json({
      users: sanitized,
      settings,
      downloads: {
        apkUrl: MESSENGER_APK_PATH,
        manifestUrl: MESSENGER_MANIFEST_PATH,
        appUrl: '/messenger'
      },
      stats: {
        totalDevices: sanitized.length,
        activeDevices: sanitized.filter((u) => u.is_active).length,
        simDevices: sanitized.filter((u) => u.device_type === 'sim_mobile').length,
        wifiOnlyDevices: sanitized.filter((u) => u.device_type === 'wifi_only').length,
        onlineNow: sanitized.filter((u) => u.is_online).length
      }
    });
  } catch (err) {
    console.error('[GET /api/messenger/admin]', err);
    return NextResponse.json({ error: 'Failed to load messenger admin data.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const body = await req.json();

    // Action 1: Save App Settings & OTA Version
    if (body.action === 'save_settings') {
      const s = body.settings || {};
      const updated = await saveMessengerSettings({
        app_name: String(s.app_name || 'Ecreation SecureComm').trim(),
        app_version: String(s.app_version || '1.0.0').trim(),
        e2ee_enabled: Boolean(s.e2ee_enabled ?? true),
        allow_audio_call: Boolean(s.allow_audio_call ?? true),
        allow_video_call: Boolean(s.allow_video_call ?? true),
        allow_screen_share: Boolean(s.allow_screen_share ?? true),
        allow_file_share: Boolean(s.allow_file_share ?? true),
        allow_group_merge: Boolean(s.allow_group_merge ?? true),
        max_file_mb: Math.min(25, Math.max(1, Number(s.max_file_mb || 10))),
        release_notes: String(s.release_notes || '').trim()
      });
      return NextResponse.json({ success: true, settings: updated });
    }

    // Action 2: Create or Update Authorized Mobile Device User
    if (body.action === 'upsert_user') {
      const u = body.user || {};
      const displayName = String(u.display_name || '').trim();
      const loginId = String(u.login_id || '').trim().toLowerCase();
      const mobileNumber = String(u.mobile_number || '').trim();
      const deviceType: DeviceType = ['sim_mobile', 'wifi_only', 'desktop'].includes(u.device_type)
        ? u.device_type
        : 'sim_mobile';
      const isActive = Boolean(u.is_active ?? true);
      const plainPassword = String(u.password || '').trim();

      if (!displayName || !loginId) {
        return NextResponse.json(
          { error: 'Display Name and Login ID are required.' },
          { status: 400 }
        );
      }

      const existingUsers = await listMessengerUsers();
      const existing = u.id ? existingUsers.find((item) => item.id === u.id) : null;

      // Prevent duplicate login_id across different devices
      const conflict = existingUsers.find(
        (item) => item.login_id.toLowerCase() === loginId && item.id !== existing?.id
      );
      if (conflict) {
        return NextResponse.json(
          { error: `Login ID "${loginId}" is already assigned to ${conflict.display_name}.` },
          { status: 409 }
        );
      }

      if (!existing && !plainPassword) {
        return NextResponse.json(
          { error: 'A password is required when creating a new mobile device account.' },
          { status: 400 }
        );
      }

      const now = new Date().toISOString();
      const record: MessengerUserRecord = {
        id: existing?.id || `dev-${crypto.randomUUID().slice(0, 8)}`,
        display_name: displayName,
        login_id: loginId,
        password_hash: plainPassword ? hashMessengerPassword(plainPassword) : existing!.password_hash,
        mobile_number: mobileNumber,
        device_type: deviceType,
        is_active: isActive,
        last_seen_at: existing?.last_seen_at || null,
        created_at: existing?.created_at || now,
        updated_at: now
      };

      const saved = await upsertMessengerUser(record);
      return NextResponse.json({ success: true, user: sanitizeAdminUser(saved) });
    }

    return NextResponse.json({ error: 'Unknown admin action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/messenger/admin]', err);
    return NextResponse.json({ error: 'Failed to save changes.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const userId = req.nextUrl.searchParams.get('userId');
    if (!userId) {
      return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
    }
    await deleteMessengerUser(userId);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[DELETE /api/messenger/admin]', err);
    return NextResponse.json({ error: 'Failed to delete device.' }, { status: 500 });
  }
}
