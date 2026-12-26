import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';
import { listMessengerUsers } from '@/lib/messenger/messengerStore';
import {
  createDefaultDeviceConfig,
  evaluateKovaSecurity,
  generateSafeKovaReply,
  isKovaActiveNow,
  type KovaDeviceConfig,
  type KovaPreset,
  type KovaTone
} from '@/lib/messenger/kovaEngine';
import {
  KOVA_RETENTION_DAYS,
  appendKovaActivityLog,
  deleteKovaActivityLogs,
  getKovaDeviceConfig,
  listKovaActivityLogs,
  loadAllKovaDeviceConfigs,
  loadKovaGlobalSettings,
  purgeExpiredKovaLogs,
  removeKovaDevicePermanent,
  saveKovaGlobalSettings,
  upsertKovaDeviceConfig
} from '@/lib/messenger/kovaStore';

const ADMIN_SEC_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff'
};

async function requireAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token).valid;
}

const VALID_PRESETS: KovaPreset[] = ['meeting', 'driving', 'focus', 'sleeping', 'custom'];
const VALID_TONES: KovaTone[] = ['warm_hinglish', 'respectful_family', 'crisp_english', 'formal_hindi'];

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const [users, configsMap, globalSettings, logs] = await Promise.all([
      listMessengerUsers(),
      loadAllKovaDeviceConfigs(),
      loadKovaGlobalSettings(),
      listKovaActivityLogs()
    ]);

    const devices = users.map((u) => {
      const cfg = configsMap[u.id]
        ? { ...createDefaultDeviceConfig(u.id), ...configsMap[u.id], userId: u.id }
        : createDefaultDeviceConfig(u.id);
      const effective = isKovaActiveNow(cfg, globalSettings);
      return {
        userId: u.id,
        displayName: u.display_name,
        loginId: u.login_id,
        mobileNumber: u.mobile_number,
        deviceType: u.device_type,
        boundDeviceModel: u.bound_device_model || '',
        isOnline: u.last_seen_at ? Date.now() - new Date(u.last_seen_at).getTime() < 90_000 : false,
        lastSeenAt: u.last_seen_at,
        config: cfg,
        effectiveActive: effective.allowed,
        effectiveReason: effective.reason
      };
    });

    const stats = {
      totalDevices: devices.length,
      assignedDevices: devices.filter((d) => d.config.assignedByAdmin).length,
      activeNowCount: devices.filter((d) => d.effectiveActive).length,
      lockedCount: devices.filter((d) => d.config.killSwitchLocked).length,
      totalCallsHandled: devices.reduce((acc, d) => acc + (d.config.totalCallsHandled || 0), 0),
      totalChatsReplied: devices.reduce((acc, d) => acc + (d.config.totalChatsReplied || 0), 0),
      blockedAttempts: devices.reduce((acc, d) => acc + (d.config.blockedPromptAttempts || 0), 0)
    };

    return NextResponse.json(
      {
        globalSettings,
        retentionDays: KOVA_RETENTION_DAYS,
        devices,
        logs: logs.slice(0, 120),
        stats
      },
      { headers: ADMIN_SEC_HEADERS }
    );
  } catch (err) {
    console.error('[GET /api/messenger/kova/admin]', err);
    return NextResponse.json({ error: 'Failed to load Kova admin controls.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || '').trim();

    if (action === 'save_global') {
      const updated = await saveKovaGlobalSettings({
        autoSystemEnabled:
          typeof body.autoSystemEnabled === 'boolean' ? body.autoSystemEnabled : undefined,
        strictSecurityFirewall: true, // Always enforced on server; cannot be disabled
        allowVoiceResponses:
          typeof body.allowVoiceResponses === 'boolean' ? body.allowVoiceResponses : undefined,
        maxAutoRepliesPerHour:
          typeof body.maxAutoRepliesPerHour === 'number'
            ? Math.max(5, Math.min(120, Math.round(body.maxAutoRepliesPerHour)))
            : undefined
      });
      return NextResponse.json({ ok: true, globalSettings: updated });
    }

    if (action === 'upsert_device') {
      const userId = String(body.userId || '').trim();
      if (!userId) {
        return NextResponse.json({ error: 'userId is required.' }, { status: 400 });
      }
      const users = await listMessengerUsers();
      const targetUser = users.find((u) => u.id === userId);
      if (!targetUser) {
        return NextResponse.json({ error: 'Target device/user not found.' }, { status: 404 });
      }

      const patch: Partial<KovaDeviceConfig> = {};
      if (typeof body.assignedByAdmin === 'boolean') patch.assignedByAdmin = body.assignedByAdmin;
      if (typeof body.active === 'boolean') patch.active = body.active;
      if (typeof body.allowUserToggle === 'boolean') patch.allowUserToggle = body.allowUserToggle;
      if (typeof body.killSwitchLocked === 'boolean') {
        patch.killSwitchLocked = body.killSwitchLocked;
        if (body.killSwitchLocked) patch.active = false;
      }
      if (typeof body.autoReplyChats === 'boolean') patch.autoReplyChats = body.autoReplyChats;
      if (typeof body.autoAttendCalls === 'boolean') patch.autoAttendCalls = body.autoAttendCalls;
      if (typeof body.ringDelaySeconds === 'number') {
        patch.ringDelaySeconds = Math.max(0, Math.min(30, Math.round(body.ringDelaySeconds)));
      }
      if (typeof body.activeWindowStart === 'string') {
        patch.activeWindowStart = body.activeWindowStart.trim().slice(0, 5);
      }
      if (typeof body.activeWindowEnd === 'string') {
        patch.activeWindowEnd = body.activeWindowEnd.trim().slice(0, 5);
      }
      if (typeof body.preset === 'string' && VALID_PRESETS.includes(body.preset as KovaPreset)) {
        patch.preset = body.preset as KovaPreset;
      }
      if (typeof body.tone === 'string' && VALID_TONES.includes(body.tone as KovaTone)) {
        patch.tone = body.tone as KovaTone;
      }
      if (typeof body.personaNotes === 'string') {
        const evalNotes = evaluateKovaSecurity(body.personaNotes);
        if (!evalNotes.allowed) {
          return NextResponse.json(
            {
              error: `Security Policy Rejected Persona Notes (${evalNotes.flags.join(', ')}). Never enter OTP, PIN, Bank, or script tokens.`
            },
            { status: 400 }
          );
        }
        patch.personaNotes = body.personaNotes.trim().slice(0, 260);
      }
      if (Array.isArray(body.vipBypassUserIds)) {
        patch.vipBypassUserIds = body.vipBypassUserIds.map((id: unknown) => String(id)).slice(0, 25);
      }

      const saved = await upsertKovaDeviceConfig(userId, patch, 'admin');
      await appendKovaActivityLog({
        userId,
        userDisplayName: targetUser.display_name,
        kind: 'admin_action',
        peerUserId: 'admin',
        peerName: 'ERP Admin',
        incomingText: `Settings updated (Assigned=${saved.assignedByAdmin}, Active=${saved.active}, Locked=${saved.killSwitchLocked})`,
        kovaReply: `Tone: ${saved.tone} • Preset: ${saved.preset}`,
        transcript: [],
        securityStatus: 'clean',
        threatFlags: [],
        durationSeconds: 0
      });

      return NextResponse.json({ ok: true, config: saved });
    }

    if (action === 'permanent_remove') {
      const userId = String(body.userId || '').trim();
      if (!userId) {
        return NextResponse.json({ error: 'userId is required.' }, { status: 400 });
      }
      await removeKovaDevicePermanent(userId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'delete_activity') {
      const deletedCount = await deleteKovaActivityLogs({
        logId: typeof body.logId === 'string' ? body.logId : undefined,
        userId: typeof body.userId === 'string' ? body.userId : undefined,
        clearAll: Boolean(body.clearAll)
      });
      return NextResponse.json({ ok: true, deletedCount });
    }

    if (action === 'purge_expired') {
      const result = await purgeExpiredKovaLogs();
      return NextResponse.json({ ok: true, ...result }, { headers: ADMIN_SEC_HEADERS });
    }

    if (action === 'security_test') {
      const userId = String(body.userId || '').trim();
      const testPrompt = String(body.testPrompt || '').trim();
      if (!testPrompt) {
        return NextResponse.json({ error: 'Provide a sample test prompt.' }, { status: 400 });
      }
      const users = await listMessengerUsers();
      const target = users.find((u) => u.id === userId) || users[0];
      const cfg = target ? await getKovaDeviceConfig(target.id) : createDefaultDeviceConfig('test');
      const result = generateSafeKovaReply({
        ownerName: target?.display_name || 'Family Member',
        cfg,
        incomingText: testPrompt,
        channel: 'call',
        callerName: 'Security Red-Team Probe'
      });
      return NextResponse.json({
        ok: true,
        blocked: !result.security.allowed,
        securityStatus: result.security.status,
        threatFlags: result.security.flags,
        intentTag: result.intentTag,
        safeOutput: result.reply
      });
    }

    return NextResponse.json({ error: 'Unknown admin action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/messenger/kova/admin]', err);
    return NextResponse.json({ error: 'Failed to update Kova settings.' }, { status: 500 });
  }
}
