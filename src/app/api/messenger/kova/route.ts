import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import { listMessengerUsers } from '@/lib/messenger/messengerStore';
import {
  evaluateKovaSecurity,
  generateSafeKovaReply,
  isKovaActiveNow,
  type KovaDeviceConfig,
  type KovaPreset,
  type KovaTone,
  type KovaTranscriptLine
} from '@/lib/messenger/kovaEngine';
import {
  appendKovaActivityLog,
  canConsumeHourlyAutoReplyQuota,
  deleteKovaActivityLogs,
  getKovaDeviceConfig,
  isPeerBlockedByCircuitBreaker,
  listKovaActivityLogs,
  loadKovaGlobalSettings,
  upsertKovaDeviceConfig
} from '@/lib/messenger/kovaStore';

const SECURE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff'
};

function secJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: SECURE_HEADERS });
}

const VALID_PRESETS: KovaPreset[] = ['meeting', 'driving', 'focus', 'sleeping', 'custom'];
const VALID_TONES: KovaTone[] = ['warm_hinglish', 'respectful_family', 'crisp_english', 'formal_hindi'];

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthenticatedMessengerUser();
    if (!session) {
      return secJson({ error: 'Unauthorized' }, 401);
    }

    const summaryOnly = req.nextUrl.searchParams.get('summaryOnly') === '1';
    const [users, cfg, globalSettings, logs] = await Promise.all([
      listMessengerUsers(),
      getKovaDeviceConfig(session.userId),
      loadKovaGlobalSettings(),
      summaryOnly ? Promise.resolve([]) : listKovaActivityLogs(session.userId)
    ]);
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return secJson({ error: 'Device revoked' }, 401);
    }

    if (!cfg.assignedByAdmin) {
      return secJson({
        assigned: false,
        effectiveActive: false,
        effectiveReason: 'Not assigned to this device by Admin'
      });
    }

    const effective = isKovaActiveNow(cfg, globalSettings);
    return secJson({
      assigned: true,
      effectiveActive: effective.allowed,
      effectiveReason: effective.reason,
      allowVoiceResponses: globalSettings.allowVoiceResponses,
      config: cfg,
      logs: summaryOnly ? [] : logs.slice(0, 20)
    });
  } catch (err) {
    console.error('[GET /api/messenger/kova]', err);
    return secJson({ error: 'Failed to load Kova profile' }, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAuthenticatedMessengerUser();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [users, cfg, globalSettings] = await Promise.all([
      listMessengerUsers(),
      getKovaDeviceConfig(session.userId),
      loadKovaGlobalSettings()
    ]);
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return NextResponse.json({ error: 'Device revoked' }, { status: 401 });
    }

    if (!cfg.assignedByAdmin) {
      return NextResponse.json(
        { error: 'Kova is not assigned to this device. Enable from Admin ERP first.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const action = String(body.action || '').trim();

    if (action === 'update_self') {
      if (cfg.killSwitchLocked) {
        return NextResponse.json(
          { error: 'Kova is locked by Admin Emergency Kill-Switch.' },
          { status: 403 }
        );
      }

      const patch: Partial<KovaDeviceConfig> = {};
      if (typeof body.active === 'boolean') {
        if (!cfg.allowUserToggle) {
          return NextResponse.json(
            { error: 'Admin has locked ON/OFF toggle for this device.' },
            { status: 403 }
          );
        }
        patch.active = body.active;
      }
      if (typeof body.preset === 'string' && VALID_PRESETS.includes(body.preset as KovaPreset)) {
        patch.preset = body.preset as KovaPreset;
      }
      if (typeof body.tone === 'string' && VALID_TONES.includes(body.tone as KovaTone)) {
        patch.tone = body.tone as KovaTone;
      }
      if (typeof body.autoReplyChats === 'boolean') patch.autoReplyChats = body.autoReplyChats;
      if (typeof body.autoAttendCalls === 'boolean') patch.autoAttendCalls = body.autoAttendCalls;
      if (typeof body.personaNotes === 'string') {
        const sec = evaluateKovaSecurity(body.personaNotes);
        if (!sec.allowed) {
          return NextResponse.json(
            { error: `Blocked unsafe note content (${sec.flags.join(', ')}). Never save OTP, PIN, or bank details.` },
            { status: 400 }
          );
        }
        patch.personaNotes = body.personaNotes.trim().slice(0, 260);
      }

      const updated = await upsertKovaDeviceConfig(me.id, patch, 'device_user');
      const effective = isKovaActiveNow(updated, globalSettings);
      return NextResponse.json({
        ok: true,
        config: updated,
        effectiveActive: effective.allowed,
        effectiveReason: effective.reason
      });
    }

    if (action === 'call_turn') {
      const effective = isKovaActiveNow(cfg, globalSettings);
      if (!effective.allowed || !cfg.autoAttendCalls) {
        return NextResponse.json(
          { error: effective.reason || 'Call Auto-Attend is currently inactive.' },
          { status: 403 }
        );
      }

      const callerId = String(body.callerId || '').slice(0, 64);
      const callerName = String(body.callerName || 'Caller').slice(0, 80);
      const callerText = String(body.callerText || '').trim().slice(0, 500);
      const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds || 0)));
      const transcript = Array.isArray(body.transcript)
        ? (body.transcript as KovaTranscriptLine[]).slice(-12)
        : [];

      if (isPeerBlockedByCircuitBreaker(me.id, callerId)) {
        return secJson({
          ok: true,
          reply: 'Security lock active due to repeated sensitive requests. Call ended safely.',
          intentTag: 'Circuit Breaker Blocked',
          securityStatus: 'injection_blocked',
          threatFlags: ['repeated_security_attempts'],
          loggedId: null
        });
      }
      if (!canConsumeHourlyAutoReplyQuota(me.id, globalSettings.maxAutoRepliesPerHour)) {
        return secJson({ error: 'Hourly bandwidth quota reached for Kova responses.' }, 429);
      }

      const { reply, security, intentTag } = generateSafeKovaReply({
        ownerName: me.display_name,
        cfg,
        incomingText: callerText,
        channel: 'call',
        callerName
      });

      const logEntry = body.finalizeLog
        ? await appendKovaActivityLog({
            userId: me.id,
            userDisplayName: me.display_name,
            kind: security.allowed ? 'call_attend' : 'security_block',
            peerUserId: callerId,
            peerName: callerName,
            incomingText: callerText || '(Initial Call Screening)',
            kovaReply: reply,
            transcript,
            securityStatus: security.status,
            threatFlags: security.flags,
            durationSeconds
          })
        : null;

      return NextResponse.json({
        ok: true,
        reply,
        intentTag,
        securityStatus: security.status,
        threatFlags: security.flags,
        loggedId: logEntry?.id || null
      });
    }

    if (action === 'delete_own_log') {
      const logId = String(body.logId || '').trim();
      if (!logId) {
        return NextResponse.json({ error: 'logId is required.' }, { status: 400 });
      }
      const mine = await listKovaActivityLogs(me.id);
      if (!mine.some((l) => l.id === logId)) {
        return NextResponse.json({ error: 'Log not found for this device.' }, { status: 404 });
      }
      const deletedCount = await deleteKovaActivityLogs({ logId });
      return NextResponse.json({ ok: true, deletedCount });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/messenger/kova]', err);
    return NextResponse.json({ error: 'Failed to process Kova request.' }, { status: 500 });
  }
}
