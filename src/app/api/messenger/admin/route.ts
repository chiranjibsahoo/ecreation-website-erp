import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';
import { hashMessengerPassword } from '@/lib/messenger/messengerAuth';
import {
  CURRENT_RELEASE_VERSION,
  MESSENGER_APK_PATH,
  MESSENGER_MANIFEST_PATH,
  bumpPatchSemver,
  compareSemver,
  deleteMessengerGroup,
  deleteMessengerUser,
  getMessengerStorageHealth,
  listMessengerGroups,
  listMessengerUsers,
  loadMessengerSettings,
  parseDeviceOsVersion,
  saveMessengerSettings,
  upsertMessengerGroup,
  upsertMessengerUser,
  type DeviceType,
  type MessengerGroupRecord,
  type MessengerUserRecord
} from '@/lib/messenger/messengerStore';
import { sendPushToUsers } from '@/lib/messenger/webPushServer';

async function requireAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token).valid;
}

function sanitizeAdminUser(u: MessengerUserRecord) {
  const onlineThresholdMs = 90_000;
  const parsedOs = parseDeviceOsVersion(u.bound_device_os);
  return {
    id: u.id,
    display_name: u.display_name,
    login_id: u.login_id,
    mobile_number: u.mobile_number,
    device_type: u.device_type,
    group_ids: u.group_ids || [],
    gps_tracking_enabled: Boolean(u.gps_tracking_enabled),
    activity_tracking_enabled: Boolean(u.activity_tracking_enabled),
    approval_status: u.approval_status || 'unlinked',
    bound_device_id: u.bound_device_id || '',
    bound_device_model: u.bound_device_model || '',
    bound_device_os: parsedOs.cleanOs || u.bound_device_os || '',
    installed_version: parsedOs.installedVersion || '',
    pending_device_id: u.pending_device_id || '',
    pending_device_model: u.pending_device_model || '',
    pending_device_os: u.pending_device_os || '',
    approved_at: u.approved_at || null,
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
    const [users, groups, settings, storageHealth] = await Promise.all([
      listMessengerUsers(),
      listMessengerGroups(),
      loadMessengerSettings(),
      getMessengerStorageHealth()
    ]);
    const sanitized = users.map(sanitizeAdminUser);
    const enrichedGroups = groups.map((g) => ({
      ...g,
      member_count: sanitized.filter((u) => u.group_ids.includes(g.id)).length
    }));

    return NextResponse.json({
      users: sanitized,
      groups: enrichedGroups,
      settings,
      latestReleaseVersion:
        compareSemver(settings.app_version, CURRENT_RELEASE_VERSION) >= 0
          ? settings.app_version
          : CURRENT_RELEASE_VERSION,
      storageHealth,
      downloads: {
        apkUrl: MESSENGER_APK_PATH,
        manifestUrl: MESSENGER_MANIFEST_PATH,
        appUrl: '/messenger'
      },
      stats: {
        totalDevices: sanitized.length,
        maxDevices: settings.max_devices || 10,
        activeDevices: sanitized.filter((u) => u.is_active).length,
        simDevices: sanitized.filter((u) => u.device_type === 'sim_mobile').length,
        wifiOnlyDevices: sanitized.filter((u) => u.device_type === 'wifi_only').length,
        desktopDevices: sanitized.filter((u) => u.device_type === 'desktop' || u.device_type === 'laptop').length,
        totalGroups: enrichedGroups.length,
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

    // Action 1: Save App Settings, Device Capacity Limit & Auto-Bump / Auto-Push OTA Version
    if (body.action === 'save_settings') {
      const s = body.settings || {};
      const current = await loadMessengerSettings();
      let nextVersion = String(s.app_version || current.app_version || CURRENT_RELEASE_VERSION).trim();
      const autoBump = body.autoBump !== false;
      const autoPush = body.autoPush !== false;

      // Auto-increment patch version whenever settings change and Admin didn't manually bump
      if (autoBump && nextVersion === current.app_version) {
        nextVersion = bumpPatchSemver(current.app_version);
      }

      const updated = await saveMessengerSettings({
        app_name: String(s.app_name || 'Ecreation SecureComm').trim(),
        app_version: nextVersion,
        max_devices: Math.min(200, Math.max(3, Number(s.max_devices || 10))),
        strict_group_isolation: Boolean(s.strict_group_isolation ?? true),
        e2ee_enabled: Boolean(s.e2ee_enabled ?? true),
        allow_audio_call: Boolean(s.allow_audio_call ?? true),
        allow_video_call: Boolean(s.allow_video_call ?? true),
        allow_screen_share: Boolean(s.allow_screen_share ?? true),
        allow_file_share: Boolean(s.allow_file_share ?? true),
        allow_group_merge: Boolean(s.allow_group_merge ?? true),
        max_file_mb: Math.min(25, Math.max(1, Number(s.max_file_mb || 10))),
        release_notes: String(s.release_notes || '').trim()
      });

      let pushedDevices = 0;
      if (autoPush) {
        const allUsers = await listMessengerUsers();
        const activeIds = allUsers.filter((u) => u.is_active).map((u) => u.id);
        if (activeIds.length > 0) {
          await sendPushToUsers(activeIds, {
            title: `SecureComm v${updated.app_version} Update Ready`,
            body: updated.release_notes || 'New update released — open SecureComm to auto-sync.',
            url: `/messenger?ota=${encodeURIComponent(updated.app_version)}`,
            tag: `ecreation-ota-${updated.app_version}`
          });
          pushedDevices = activeIds.length;
        }
      }

      return NextResponse.json({ success: true, settings: updated, pushedDevices });
    }

    // Action 1B: Manually Push OTA Update Notification to specific or all outdated devices
    if (body.action === 'push_ota_update') {
      const [settings, allUsers] = await Promise.all([loadMessengerSettings(), listMessengerUsers()]);
      const requestedIds: string[] = Array.isArray(body.userIds) ? body.userIds : [];
      const targets =
        requestedIds.length > 0
          ? allUsers.filter((u) => u.is_active && requestedIds.includes(u.id))
          : allUsers.filter((u) => {
              if (!u.is_active) return false;
              const inst = parseDeviceOsVersion(u.bound_device_os).installedVersion;
              return !inst || compareSemver(inst, settings.app_version) < 0;
            });

      const targetIds = targets.map((u) => u.id);
      if (targetIds.length > 0) {
        await sendPushToUsers(targetIds, {
          title: `Update Available: SecureComm v${settings.app_version}`,
          body: 'Tap to auto-update your SecureComm app to the latest version.',
          url: `/messenger?ota=${encodeURIComponent(settings.app_version)}`,
          tag: `ecreation-ota-${settings.app_version}`
        });
      }

      return NextResponse.json({
        success: true,
        version: settings.app_version,
        pushedUserIds: targetIds,
        pushedCount: targetIds.length
      });
    }

    // Action 2: Create or Update Private Access Group
    if (body.action === 'upsert_group') {
      const g = body.group || {};
      const name = String(g.name || '').trim();
      const description = String(g.description || '').trim();
      const isPrivate = Boolean(g.is_private ?? true);
      const isActive = Boolean(g.is_active ?? true);

      if (!name) {
        return NextResponse.json({ error: 'Group Name is required.' }, { status: 400 });
      }

      const existingGroups = await listMessengerGroups();
      const existing = g.id ? existingGroups.find((item) => item.id === g.id) : null;
      const now = new Date().toISOString();

      const slugId =
        existing?.id ||
        `grp-${name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 20)}-${crypto.randomUUID().slice(0, 4)}`;

      const record: MessengerGroupRecord = {
        id: slugId,
        name,
        description,
        is_private: isPrivate,
        is_active: isActive,
        created_at: existing?.created_at || now,
        updated_at: now
      };

      const saved = await upsertMessengerGroup(record);
      return NextResponse.json({ success: true, group: saved });
    }

    // Action 3: Create or Update Authorized Mobile / Desktop / Laptop User
    if (body.action === 'upsert_user') {
      const u = body.user || {};
      const displayName = String(u.display_name || '').trim();
      const loginId = String(u.login_id || '').trim().toLowerCase();
      const mobileNumber = String(u.mobile_number || '').trim();
      const deviceType: DeviceType = ['sim_mobile', 'wifi_only', 'desktop', 'laptop'].includes(u.device_type)
        ? u.device_type
        : 'sim_mobile';
      const isActive = Boolean(u.is_active ?? true);
      const plainPassword = String(u.password || '').trim();
      const groupIds: string[] = Array.isArray(u.group_ids)
        ? Array.from(new Set(u.group_ids.map((x: unknown) => String(x).trim()).filter(Boolean)))
        : [];

      if (!displayName || !loginId) {
        return NextResponse.json(
          { error: 'Display Name and Login ID are required.' },
          { status: 400 }
        );
      }

      if (groupIds.length === 0) {
        return NextResponse.json(
          { error: 'Please assign at least one Private Group to this device.' },
          { status: 400 }
        );
      }

      const [existingUsers, settings] = await Promise.all([
        listMessengerUsers(),
        loadMessengerSettings()
      ]);
      const existing = u.id ? existingUsers.find((item) => item.id === u.id) : null;

      // Enforce scalable device capacity limit (configurable in Settings)
      const maxDevices = settings.max_devices || 10;
      if (!existing && existingUsers.length >= maxDevices) {
        return NextResponse.json(
          {
            error: `Device limit reached (${existingUsers.length}/${maxDevices}). Increase "Max Allowed Devices" in Messenger Settings to add more mobiles or desktops/laptops.`
          },
          { status: 403 }
        );
      }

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
          { error: 'A password is required when creating a new device account.' },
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
        group_ids: groupIds,
        gps_tracking_enabled: Boolean(u.gps_tracking_enabled ?? existing?.gps_tracking_enabled ?? false),
        activity_tracking_enabled: Boolean(
          u.activity_tracking_enabled ?? existing?.activity_tracking_enabled ?? false
        ),
        approval_status: existing?.approval_status || 'unlinked',
        bound_device_id: existing?.bound_device_id || '',
        bound_device_model: existing?.bound_device_model || '',
        bound_device_os: existing?.bound_device_os || '',
        pending_device_id: existing?.pending_device_id || '',
        pending_device_model: existing?.pending_device_model || '',
        pending_device_os: existing?.pending_device_os || '',
        approved_at: existing?.approved_at || null,
        is_active: isActive,
        last_seen_at: existing?.last_seen_at || null,
        created_at: existing?.created_at || now,
        updated_at: now
      };

      const saved = await upsertMessengerUser(record);
      return NextResponse.json({
        success: true,
        user: sanitizeAdminUser(saved.record),
        persistedToSupabase: saved.persistedToSupabase,
        storageWarning: saved.persistedToSupabase
          ? null
          : saved.error ||
            'Saved to temporary server memory only. Run supabase/migrations/20261205_secure_messenger.sql in Supabase SQL Editor for permanent persistence.'
      });
    }

    // Action 4: Approve & Bind Pending Device (auto-enables GPS + Social Activity tracking!)
    if (body.action === 'approve_device') {
      const userId = String(body.userId || '').trim();
      const existingUsers = await listMessengerUsers();
      const existing = existingUsers.find((u) => u.id === userId);
      if (!existing) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }
      const nextDeviceId = existing.pending_device_id || existing.bound_device_id;
      if (!nextDeviceId) {
        return NextResponse.json(
          { error: 'No downloaded device detected yet. Ask the user to install & sign in once first.' },
          { status: 400 }
        );
      }
      const saved = await upsertMessengerUser({
        ...existing,
        approval_status: 'approved',
        bound_device_id: nextDeviceId,
        bound_device_model: existing.pending_device_model || existing.bound_device_model || 'Authorized Device',
        bound_device_os: existing.pending_device_os || existing.bound_device_os || '',
        pending_device_id: '',
        pending_device_model: '',
        pending_device_os: '',
        approved_at: new Date().toISOString(),
        // Automatically enable GPS & Social Activity tracking on Admin approval!
        gps_tracking_enabled: true,
        activity_tracking_enabled: true
      });
      return NextResponse.json({
        success: true,
        user: sanitizeAdminUser(saved.record),
        persistedToSupabase: saved.persistedToSupabase
      });
    }

    // Action 5: Reject Pending Device
    if (body.action === 'reject_device') {
      const userId = String(body.userId || '').trim();
      const existingUsers = await listMessengerUsers();
      const existing = existingUsers.find((u) => u.id === userId);
      if (!existing) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }
      const saved = await upsertMessengerUser({
        ...existing,
        approval_status: 'rejected',
        bound_device_id: '',
        bound_device_model: '',
        bound_device_os: '',
        gps_tracking_enabled: false,
        activity_tracking_enabled: false
      });
      return NextResponse.json({
        success: true,
        user: sanitizeAdminUser(saved.record),
        persistedToSupabase: saved.persistedToSupabase
      });
    }

    // Action 6: Unbind / Reset Device (for switching to a new phone later)
    if (body.action === 'unbind_device') {
      const userId = String(body.userId || '').trim();
      const existingUsers = await listMessengerUsers();
      const existing = existingUsers.find((u) => u.id === userId);
      if (!existing) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }
      const saved = await upsertMessengerUser({
        ...existing,
        approval_status: 'unlinked',
        bound_device_id: '',
        bound_device_model: '',
        bound_device_os: '',
        pending_device_id: '',
        pending_device_model: '',
        pending_device_os: '',
        approved_at: null
      });
      return NextResponse.json({
        success: true,
        user: sanitizeAdminUser(saved.record),
        persistedToSupabase: saved.persistedToSupabase
      });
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
    const groupId = req.nextUrl.searchParams.get('groupId');

    if (groupId) {
      await deleteMessengerGroup(groupId);
      return NextResponse.json({ success: true });
    }

    if (userId) {
      await deleteMessengerUser(userId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Missing userId or groupId' }, { status: 400 });
  } catch (err) {
    console.error('[DELETE /api/messenger/admin]', err);
    return NextResponse.json({ error: 'Failed to delete record.' }, { status: 500 });
  }
}
