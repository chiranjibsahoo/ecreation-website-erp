import { NextResponse } from 'next/server';
import { loadAllBlogPosts } from '@/lib/blog/blogEngine';

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  try {
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.ecreate.in').replace(/\/$/, '');
    const posts = await loadAllBlogPosts(false);
    const items = posts
      .slice(0, 40)
      .map((post) => {
        const link = `${baseUrl}/blog/${post.slug}`;
        const pubDate = new Date(post.publishedAt).toUTCString();
        return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <description>${escapeXml(post.seoDescription || post.excerpt)}</description>
      <category>${escapeXml(post.category)}</category>
      <pubDate>${escapeXml(pubDate)}</pubDate>
    </item>`;
      })
      .join('\n');

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Ecreation IT Solution — Engineering Journal &amp; SEO Insights</title>
    <link>${escapeXml(`${baseUrl}/blog`)}</link>
    <description>Original guides on custom ERP software, AI automation, Next.js SEO architecture, and enterprise cloud engineering.</description>
    <language>en-in</language>
    <atom:link href="${escapeXml(`${baseUrl}/feed.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;

    return new NextResponse(rssXml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600'
      }
    });
  } catch (err) {
    console.error('[GET /feed.xml Error]', err);
    return new NextResponse('Failed to build RSS feed', { status: 500 });
  }
}
