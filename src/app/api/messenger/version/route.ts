import { NextResponse } from 'next/server';
import {
  MESSENGER_APK_PATH,
  MESSENGER_MANIFEST_PATH,
  loadMessengerSettings
} from '@/lib/messenger/messengerStore';

export async function GET() {
  try {
    const settings = await loadMessengerSettings();
    return NextResponse.json({
      appName: settings.app_name,
      version: settings.app_version,
      releaseNotes: settings.release_notes,
      apkUrl: MESSENGER_APK_PATH,
      manifestUrl: MESSENGER_MANIFEST_PATH,
      updatedAt: settings.updated_at,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    console.error('[GET /api/messenger/version]', err);
    return NextResponse.json({ error: 'Version check failed' }, { status: 500 });
  }
}
