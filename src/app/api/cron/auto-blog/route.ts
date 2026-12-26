import { NextRequest, NextResponse } from 'next/server';
import { generateAndPublishAutoBlog } from '@/lib/blog/blogEngine';
import { purgeExpiredKovaLogs } from '@/lib/messenger/kovaStore';

// Scheduled Vercel Cron endpoint (runs daily via vercel.json — zero extra cron cost)
export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const auth = req.headers.get('authorization');
      if (auth !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized cron request' }, { status: 401 });
      }
    }

    const [result, kovaPurge] = await Promise.all([
      generateAndPublishAutoBlog(false),
      purgeExpiredKovaLogs().catch(() => ({ keptCount: 0, purgedCount: 0 }))
    ]);
    return NextResponse.json({ success: true, ...result, kovaPurge });
  } catch (err) {
    console.error('[Cron Auto-Blog Error]', err);
    return NextResponse.json({ error: 'Auto-blog cron execution failed' }, { status: 500 });
  }
}
