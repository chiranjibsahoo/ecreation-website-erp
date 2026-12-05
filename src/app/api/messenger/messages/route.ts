import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedMessengerUser } from '@/lib/messenger/messengerAuth';
import {
  addMessengerMessage,
  listMessengerUsers,
  listRoomMessages,
  loadMessengerSettings,
  touchMessengerUserPresence,
  type MessengerMessageRecord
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

    const roomId = req.nextUrl.searchParams.get('roomId') || 'group:all';
    const after = req.nextUrl.searchParams.get('after') || undefined;

    await touchMessengerUserPresence(me.id);
    const messages = await listRoomMessages(roomId, after);

    return NextResponse.json({ messages });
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

    const users = await listMessengerUsers();
    const me = users.find((u) => u.id === session.userId && u.is_active);
    if (!me) {
      return NextResponse.json({ error: 'Device revoked' }, { status: 401 });
    }

    const settings = await loadMessengerSettings();
    const payload = await req.json();

    const roomId = String(payload.roomId || 'group:all').trim();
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

    return NextResponse.json({ message: saved });
  } catch (err) {
    console.error('[POST /api/messenger/messages]', err);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
