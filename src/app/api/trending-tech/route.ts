import { NextResponse } from 'next/server';
import { fetchTrendingTechSignals } from '@/lib/blog/trendingTech';

export async function GET() {
  try {
    const data = await fetchTrendingTechSignals(6);
    return NextResponse.json(
      { success: true, ...data },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
        },
      }
    );
  } catch {
    return NextResponse.json({ success: false, items: [], liveFetched: false }, { status: 200 });
  }
}
