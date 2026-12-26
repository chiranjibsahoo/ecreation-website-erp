import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import {
  addMessengerMessage,
  listMessengerGroups,
  listMessengerUsers,
  listRoomMessages,
  loadMessengerSettings,
  markRoomMessagesReadAndGetReceipts,
  touchMessengerUserPresence,
  usersShareGroup,
  type MessengerGroupRecord,
  type MessengerMessageRecord,
  type MessengerUserRecord
} from '@/lib/messenger/messengerStore';
import { sendPushToUsers } from '@/lib/messenger/webPushServer';
import {
  KOVA_AUTO_PREFIX,
  buildSafeSecurityRefusal,
  generateSafeKovaReply,
  isKovaActiveNow
} from '@/lib/messenger/kovaEngine';
import {
  appendKovaActivityLog,
  canConsumeHourlyAutoReplyQuota,
  canTriggerRoomAutoReply,
  getKovaDeviceConfig,
  isPeerBlockedByCircuitBreaker,
  loadKovaGlobalSettings
} from '@/lib/messenger/kovaStore';

function canAccessRoom(
  me: MessengerUserRecord,
  roomId: string,
  allUsers: MessengerUserRecord[],
  allGroups: MessengerGroupRecord[]
): boolean {
  const activeGroupIds = new Set(allGroups.filter((g) => g.is_active).map((g) => g.id));

  if (roomId.startsWith('grp:')) {
    const groupId = roomId.slice(4);
    return activeGroupIds.has(groupId) && (me.group_ids || []).includes(groupId);
  }

  if (roomId.startsWith('dm:')) {
    const parts = roomId.slice(3).split(':');
    if (parts.length !== 2 || !parts.includes(me.id)) return false;
    const otherId = parts.find((id) => id !== me.id);
    if (!otherId) return false;
    const other = allUsers.find((u) => u.id === otherId && u.is_active);
    if (!other) return false;
    // Strict Group Privatization: users can only DM peers inside their shared group(s)
    return usersShareGroup(me, other, activeGroupIds);
  }

  return false;
}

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

    const roomId = req.nextUrl.searchParams.get('roomId') || '';
    if (!roomId || !canAccessRoom(me, roomId, users, groups)) {
      return NextResponse.json(
        { error: 'Access denied: you are not authorized for this private group or peer.' },
        { status: 403 }
      );
    }

    const after = req.nextUrl.searchParams.get('after') || undefined;
    const markRead = req.nextUrl.searchParams.get('markRead') !== '0';

    const [messages, receipts] = await Promise.all([
      listRoomMessages(roomId, after),
      markRoomMessagesReadAndGetReceipts(roomId, me.id, markRead),
      touchMessengerUserPresence(me.id)
    ]);

    return NextResponse.json({ messages, receipts });
  } catch (err) {
    console.error('[GET /api/messenger/messages]', err);
    return NextResponse.json({ error: 'Failed to load messages' }, { status: 500 });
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

    const payload = await req.json();
    const roomId = String(payload.roomId || '').trim();
    if (!roomId || !canAccessRoom(me, roomId, users, groups)) {
      return NextResponse.json(
        { error: 'Access denied: restricted to members of your private group.' },
        { status: 403 }
      );
    }

    const messageType = (['text', 'image', 'document', 'system'].includes(payload.messageType)
      ? payload.messageType
      : 'text') as MessengerMessageRecord['message_type'];
    const body = String(payload.body || '');
    const isEncrypted = Boolean(payload.isEncrypted);
    const fileName = String(payload.fileName || '');
    const fileMime = String(payload.fileMime || '');
    const fileSize = Number(payload.fileSize || 0);
    const fileData = String(payload.fileData || '');

    if ((messageType === 'image' || messageType === 'document') && !settings.allow_file_share) {
      return NextResponse.json({ error: 'File sharing is disabled by Admin.' }, { status: 403 });
    }

    const ALLOWED_VOICE_MIMES = new Set([
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/aac',
      'audio/mpeg',
      'audio/wav',
      'audio/x-m4a'
    ]);
    const baseMime = fileMime.toLowerCase().split(';')[0].trim();
    const isVoiceMessage = messageType === 'document' && baseMime.startsWith('audio/');
    const MAX_VOICE_BYTES = 350 * 1024; // 350 KB hard cap (~30s compressed voice note)

    if (isVoiceMessage) {
      if (!ALLOWED_VOICE_MIMES.has(baseMime)) {
        return NextResponse.json(
          { error: 'Unsupported audio format for voice message.' },
          { status: 400 }
        );
      }
      if (fileSize > MAX_VOICE_BYTES || fileData.length > 520_000) {
        return NextResponse.json(
          { error: 'Voice message exceeds the 30-second / 350 KB security limit.' },
          { status: 413 }
        );
      }
    }

    const maxBytes = Math.max(1, settings.max_file_mb || 10) * 1024 * 1024;
    if (fileSize > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds admin limit of ${settings.max_file_mb} MB.` },
        { status: 413 }
      );
    }

    if (!body && !fileData) {
      return NextResponse.json({ error: 'Empty message' }, { status: 400 });
    }

    const msg: MessengerMessageRecord = {
      id: typeof payload.id === 'string' && payload.id.length > 6 ? payload.id : `msg-${crypto.randomUUID()}`,
      room_id: roomId,
      sender_id: me.id,
      sender_name: me.display_name,
      body,
      is_encrypted: isEncrypted,
      message_type: messageType,
      file_name: fileName,
      file_mime: fileMime,
      file_size: fileSize,
      file_data: fileData,
      created_at:
        typeof payload.createdAt === 'string' && !Number.isNaN(Date.parse(payload.createdAt))
          ? payload.createdAt
          : new Date().toISOString()
    };

    await touchMessengerUserPresence(me.id);
    const saved = await addMessengerMessage(msg);

    // Dispatch background lock-screen Web Push notification to recipient(s)
    const recipientIds: string[] = [];
    if (roomId.startsWith('dm:')) {
      const otherId = roomId.slice(3).split(':').find((id) => id !== me.id);
      if (otherId) recipientIds.push(otherId);
    } else if (roomId.startsWith('grp:')) {
      const gid = roomId.slice(4);
      for (const u of users) {
        if (u.is_active && u.id !== me.id && (u.group_ids || []).includes(gid)) {
          recipientIds.push(u.id);
        }
      }
    }

    if (recipientIds.length > 0) {
      const kindLabel =
        messageType === 'image'
          ? 'Sent you a photo — tap to view'
          : isVoiceMessage
          ? 'Sent you a voice message — tap to listen'
          : messageType === 'document'
          ? `Sent you a document (${fileName || 'file'}) — tap to open`
          : 'Sent you a new message — tap to open';
      const groupObj = roomId.startsWith('grp:')
        ? groups.find((g) => g.id === roomId.slice(4))
        : null;
      const pushTitle = groupObj
        ? `${groupObj.name} • ${me.display_name}`
        : `New Message from ${me.display_name}`;

      await sendPushToUsers(recipientIds, {
        title: pushTitle,
        body: kindLabel,
        url: `/messenger?room=${encodeURIComponent(roomId)}`,
        tag: `msg-${roomId}`
      });
    }

    // Kova Auto-Reply & Security Firewall hook for Direct Messages (skipping Kova's own replies to prevent loops)
    let kovaAutoReplyMsg: MessengerMessageRecord | null = null;
    if (
      roomId.startsWith('dm:') &&
      recipientIds.length === 1 &&
      messageType === 'text' &&
      !body.startsWith(KOVA_AUTO_PREFIX) &&
      !body.startsWith('[Kova]')
    ) {
      const targetId = recipientIds[0];
      const targetUser = users.find((u) => u.id === targetId && u.is_active);
      if (targetUser) {
        const [kovaCfg, globalCfg] = await Promise.all([
          getKovaDeviceConfig(targetId),
          loadKovaGlobalSettings()
        ]);
        const effective = isKovaActiveNow(kovaCfg, globalCfg);
        const isVip = (kovaCfg.vipBypassUserIds || []).includes(me.id);
        const peerBlocked = isPeerBlockedByCircuitBreaker(targetId, me.id);

        if (
          effective.allowed &&
          kovaCfg.autoReplyChats &&
          !isVip &&
          !peerBlocked &&
          canTriggerRoomAutoReply(roomId, targetId, 60_000) &&
          canConsumeHourlyAutoReplyQuota(targetId, globalCfg.maxAutoRepliesPerHour)
        ) {
          let replyText = '';
          let securityStatus: 'clean' | 'sensitive_blocked' | 'injection_blocked' = 'clean';
          let threatFlags: string[] = [];
          let loggedIncoming = '';

          if (isEncrypted && body.startsWith('E2EE:')) {
            // Respect Zero-Knowledge E2EE: never attempt to read ciphertext on server; return safe busy guard notice
            loggedIncoming = '[End-to-End Encrypted Message]';
            replyText = buildSafeSecurityRefusal(kovaCfg.tone, 'clean');
          } else {
            loggedIncoming = body.slice(0, 220);
            const gen = generateSafeKovaReply({
              ownerName: targetUser.display_name,
              cfg: kovaCfg,
              incomingText: body,
              channel: 'chat',
              callerName: me.display_name
            });
            replyText = gen.reply;
            securityStatus = gen.security.status;
            threatFlags = gen.security.flags;
          }

          const kovaMsg: MessengerMessageRecord = {
            id: `msg-kova-${crypto.randomUUID()}`,
            room_id: roomId,
            sender_id: targetUser.id,
            sender_name: `${targetUser.display_name} • Kova`,
            body: `${KOVA_AUTO_PREFIX} ${replyText}`,
            is_encrypted: false,
            message_type: 'text',
            file_name: '',
            file_mime: '',
            file_size: 0,
            file_data: '',
            created_at: new Date(Date.now() + 250).toISOString()
          };
          kovaAutoReplyMsg = await addMessengerMessage(kovaMsg);

          await appendKovaActivityLog({
            userId: targetUser.id,
            userDisplayName: targetUser.display_name,
            kind: securityStatus === 'clean' ? 'chat_reply' : 'security_block',
            peerUserId: me.id,
            peerName: me.display_name,
            incomingText: loggedIncoming,
            kovaReply: replyText,
            transcript: [],
            securityStatus,
            threatFlags,
            durationSeconds: 0
          });
        }
      }
    }

    return NextResponse.json({ message: saved, kovaAutoReply: kovaAutoReplyMsg });
  } catch (err) {
    console.error('[POST /api/messenger/messages]', err);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
