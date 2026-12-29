export interface TrendingTechItem {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  domain: 'Web & SEO' | 'Enterprise ERP' | 'Artificial Intelligence' | 'Cloud & Security' | 'Mobile Engineering';
  takeaway: string;
  relatedServiceLabel: string;
  relatedServiceHref: string;
}

const FALLBACK_TECH_PULSE: TrendingTechItem[] = [
  {
    id: 'pulse-nextjs-cwv',
    title: 'Edge Streaming & React Server Components: Why Sub-Second LCP Drives B2B Lead Conversions',
    source: 'Web Engineering Radar',
    url: 'https://nextjs.org/blog',
    publishedAt: '2026-12-28',
    domain: 'Web & SEO',
    takeaway: 'Eliminating client-side render blocking boosts Google Core Web Vitals and organic enquiry rates.',
    relatedServiceLabel: 'Web & SEO Architecture',
    relatedServiceHref: '/solutions/website-design-company-noida',
  },
  {
    id: 'pulse-erp-gst',
    title: 'Automated GST E-Invoicing & Real-Time Inventory Traceability for Indian SMEs',
    source: 'Enterprise Tech Digest',
    url: 'https://www.postgresql.org/about/newsarchive/',
    publishedAt: '2026-12-27',
    domain: 'Enterprise ERP',
    takeaway: 'Replacing disconnected spreadsheets with role-based PostgreSQL ERP cuts reconciliation delays.',
    relatedServiceLabel: 'Custom ERP India',
    relatedServiceHref: '/solutions/custom-erp-software-india',
  },
  {
    id: 'pulse-ai-guardrails',
    title: 'Deterministic Prompt Firewalls & Safe Voice/Chat AI Agents in Customer Support',
    source: 'AI Security Brief',
    url: 'https://owasp.org/www-project-top-10-for-large-language-model-applications/',
    publishedAt: '2026-12-26',
    domain: 'Artificial Intelligence',
    takeaway: 'Production AI bots must enforce strict zero-speculation and anti-OTP rules at the server boundary.',
    relatedServiceLabel: 'AI & Automation',
    relatedServiceHref: '/services/ai-automation-workflows',
  },
  {
    id: 'pulse-rls-zero-trust',
    title: 'Database Row-Level Security (RLS) & Zero-Trust APIs for Multi-Tenant SaaS Portals',
    source: 'Cloud Security Watch',
    url: 'https://supabase.com/blog',
    publishedAt: '2026-12-25',
    domain: 'Cloud & Security',
    takeaway: 'Enforcing tenant isolation inside PostgreSQL prevents accidental cross-account data leaks.',
    relatedServiceLabel: 'Cloud & Cyber Security',
    relatedServiceHref: '/services/cloud-devops-infrastructure',
  },
  {
    id: 'pulse-android-sync',
    title: 'Reliable Background Telemetry & WebRTC Calling Patterns on Android 14+',
    source: 'Mobile Systems Digest',
    url: 'https://developer.android.com/about/versions/14',
    publishedAt: '2026-12-24',
    domain: 'Mobile Engineering',
    takeaway: 'Resilient foreground services and network reconnect hooks keep enterprise mobile apps dependable.',
    relatedServiceLabel: 'Mobile Apps',
    relatedServiceHref: '/services/mobile-app-development',
  },
];

function classifyTechDomain(title: string, tags: string[] = []): {
  domain: TrendingTechItem['domain'];
  relatedServiceLabel: string;
  relatedServiceHref: string;
  takeaway: string;
} {
  const hay = `${title} ${tags.join(' ')}`.toLowerCase();
  if (/(ai|llm|agent|gpt|gemini|chatbot|voice|rag|ocr)/.test(hay)) {
    return {
      domain: 'Artificial Intelligence',
      relatedServiceLabel: 'AI Workflows & Bots',
      relatedServiceHref: '/services/ai-automation-workflows',
      takeaway: 'Practical AI workflows automate customer triage and data extraction while keeping strict human guardrails.',
    };
  }
  if (/(postgres|database|sql|erp|crm|fintech|billing|invoice|accounting|saas)/.test(hay)) {
    return {
      domain: 'Enterprise ERP',
      relatedServiceLabel: 'Custom ERP India',
      relatedServiceHref: '/solutions/custom-erp-software-india',
      takeaway: 'Clean relational indexing and automated billing ledgers eliminate multi-branch spreadsheet errors.',
    };
  }
  if (/(security|vulnerability|oauth|csp|cloud|devops|kubernetes|docker|zero-trust)/.test(hay)) {
    return {
      domain: 'Cloud & Security',
      relatedServiceLabel: 'Cloud & Security',
      relatedServiceHref: '/services/cloud-devops-infrastructure',
      takeaway: 'Defense-in-depth headers, RBAC, and automated rollbacks protect mission-critical business systems.',
    };
  }
  if (/(android|ios|mobile|flutter|react native|webrtc|pwa|apk)/.test(hay)) {
    return {
      domain: 'Mobile Engineering',
      relatedServiceLabel: 'Mobile App Dev',
      relatedServiceHref: '/services/mobile-app-development',
      takeaway: 'Offline-resilient mobile engineering delivers smooth field-team sync and real-time push alerts.',
    };
  }
  return {
    domain: 'Web & SEO',
    relatedServiceLabel: 'Next.js & SEO',
    relatedServiceHref: '/solutions/website-design-company-noida',
    takeaway: 'Sub-second server rendering and clean structured schemas lift both search rankings and visitor trust.',
  };
}

/**
 * Fetches curated live trending engineering news from public Dev.to / HN APIs,
 * filtered strictly to business-relevant tech domains mapped to Ecreation's solutions.
 * Always falls back cleanly if upstream sources time out or rate-limit.
 */
export async function fetchTrendingTechSignals(limit = 5): Promise<{
  items: TrendingTechItem[];
  liveFetched: boolean;
}> {
  const collected: TrendingTechItem[] = [];
  const seenTitles = new Set<string>();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);

    const [devRes, hnRes] = await Promise.allSettled([
      fetch('https://dev.to/api/articles?top=7&per_page=14', {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }),
      fetch(
        'https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=12&query=nextjs%20OR%20postgres%20OR%20ai%20OR%20security',
        {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        }
      ),
    ]);

    clearTimeout(timer);

    if (devRes.status === 'fulfilled' && devRes.value.ok) {
      const devPosts = (await devRes.value.json()) as Array<{
        id?: number;
        title?: string;
        url?: string;
        published_at?: string;
        tag_list?: string[];
      }>;
      if (Array.isArray(devPosts)) {
        for (const p of devPosts) {
          const title = (p.title || '').trim();
          const url = (p.url || '').trim();
          if (!title || !url || seenTitles.has(title.toLowerCase())) continue;
          if (!/(next|react|seo|ai|agent|postgres|sql|erp|cloud|security|api|mobile|android|web|saas)/i.test(`${title} ${(p.tag_list || []).join(' ')}`)) {
            continue;
          }
          seenTitles.add(title.toLowerCase());
          const meta = classifyTechDomain(title, p.tag_list || []);
          collected.push({
            id: `dev-${p.id || collected.length}`,
            title,
            source: 'DEV Engineering Community',
            url,
            publishedAt: (p.published_at || new Date().toISOString()).slice(0, 10),
            ...meta,
          });
        }
      }
    }

    if (hnRes.status === 'fulfilled' && hnRes.value.ok) {
      const hnJson = (await hnRes.value.json()) as {
        hits?: Array<{ objectID?: string; title?: string; url?: string; created_at?: string }>;
      };
      for (const h of hnJson.hits || []) {
        const title = (h.title || '').trim();
        const url = (h.url || '').trim();
        if (!title || !url || seenTitles.has(title.toLowerCase())) continue;
        if (!/(next|react|seo|ai|llm|postgres|database|erp|cloud|security|mobile|android|web|saas)/i.test(title)) {
          continue;
        }
        seenTitles.add(title.toLowerCase());
        const meta = classifyTechDomain(title);
        collected.push({
          id: `hn-${h.objectID || collected.length}`,
          title,
          source: 'Hacker News Tech Signal',
          url,
          publishedAt: (h.created_at || new Date().toISOString()).slice(0, 10),
          ...meta,
        });
      }
    }
  } catch {
    // Graceful fallback below
  }

  if (collected.length === 0) {
    return { items: FALLBACK_TECH_PULSE.slice(0, limit), liveFetched: false };
  }

  // Ensure diverse domain spread first
  const byDomain = new Map<string, TrendingTechItem>();
  for (const item of collected) {
    if (!byDomain.has(item.domain)) {
      byDomain.set(item.domain, item);
    }
  }
  const diverse = Array.from(byDomain.values());
  for (const item of collected) {
    if (diverse.length >= limit) break;
    if (!diverse.some((d) => d.id === item.id)) diverse.push(item);
  }

  return { items: diverse.slice(0, limit), liveFetched: true };
}
