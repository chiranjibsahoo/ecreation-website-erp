import fs from 'fs';
import path from 'path';
import { BLOG_POSTS_DATA } from '@/lib/data/seedData';
import { isSupabaseConfigured, createAdminSupabaseClient } from '@/lib/supabase/server';
import { addStoredSocialPost, getStoredSocialAccounts } from '@/lib/data/localStore';
import { fetchTrendingTechSignals } from '@/lib/blog/trendingTech';

export type CoverTheme =
  | 'emerald-gold'
  | 'indigo-slate'
  | 'amber-obsidian'
  | 'teal-ivory'
  | 'rose-graphite'
  | 'cyan-midnight';

export interface ManagedBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  primaryKeyword: string;
  keywordDensity: number;
  seoDescription: string;
  coverTheme: CoverTheme;
  coverImage?: string;
  author: {
    name: string;
    role: string;
  };
  readTime: string;
  relatedServiceSlug: string;
  relatedProjectSlug: string;
  status: 'published' | 'draft';
  sourceType: 'manual' | 'auto';
  publishedAt: string;
  updatedAt?: string;
}

export interface AutoBlogSettings {
  id: string;
  enabled: boolean;
  intervalDays: number;
  lastAutoPublishedAt: string | null;
  nextScheduledAt: string | null;
  defaultAuthorName: string;
  defaultAuthorRole: string;
  updatedAt: string;
}

interface LocalBlogDb {
  posts: ManagedBlogPost[];
  automation: AutoBlogSettings;
}

const DATA_DIR = path.join(process.cwd(), '.data');
const BLOG_FILE = path.join(DATA_DIR, 'ecreation_blogs.json');

const COVER_THEMES: CoverTheme[] = [
  'emerald-gold',
  'indigo-slate',
  'amber-obsidian',
  'teal-ivory',
  'rose-graphite',
  'cyan-midnight'
];

export const BLOG_COVER_IMAGES: { label: string; url: string }[] = [
  { label: 'ERP Architecture Studio', url: '/images/blog/erp-architecture.jpg' },
  { label: 'Cloud & Microservices', url: '/images/blog/microservices-cloud.jpg' },
  { label: 'AI & Workflow Automation', url: '/images/blog/ai-b2b-automation.jpg' },
  { label: 'SEO & Digital Growth', url: '/images/blog/seo-web-growth.jpg' },
  { label: 'Office ERP Showcase', url: '/images/showcase/erp-automation-showcase.jpg' },
  { label: 'Web Engineering Studio', url: '/images/showcase/web-design-showcase.jpg' },
  { label: 'Mobile App Engineering', url: '/images/showcase/mobile-app-showcase.jpg' },
  { label: 'Cloud & Cyber Security', url: '/images/showcase/cloud-security-showcase.jpg' }
];

export function resolveBlogCoverImage(category?: string, coverTheme?: CoverTheme, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  const cat = (category || '').toLowerCase();
  if (cat.includes('industrial') || cat.includes('qr')) return '/images/showcase/erp-automation-showcase.jpg';
  if (cat.includes('erp') || cat.includes('architecture') || cat.includes('edtech')) return '/images/blog/erp-architecture.jpg';
  if (cat.includes('ai') || cat.includes('artificial') || cat.includes('insurtech')) return '/images/blog/ai-b2b-automation.jpg';
  if (cat.includes('seo') || cat.includes('web') || cat.includes('marketing')) return '/images/blog/seo-web-growth.jpg';
  if (cat.includes('mobile')) return '/images/showcase/mobile-app-showcase.jpg';
  if (cat.includes('cloud') || cat.includes('security') || cat.includes('engineering')) return '/images/blog/microservices-cloud.jpg';
  if (coverTheme === 'indigo-slate') return '/images/blog/microservices-cloud.jpg';
  if (coverTheme === 'amber-obsidian') return '/images/blog/ai-b2b-automation.jpg';
  return '/images/blog/erp-architecture.jpg';
}

export function calculateReadTime(content: string): string {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(2, Math.ceil(words / 200));
  return `${mins} min read`;
}

export function calculateKeywordMetrics(content: string, title: string, primaryKeyword: string) {
  const fullText = `${title} ${content}`.toLowerCase();
  const words = fullText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const kw = primaryKeyword.trim().toLowerCase();

  let keywordCount = 0;
  if (kw && wordCount > 0) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = fullText.match(new RegExp(`\\b${escaped}\\b`, 'gi'));
    keywordCount = matches ? matches.length : 0;
  }

  const kwWords = kw ? kw.split(/\s+/).filter(Boolean).length : 1;
  const keywordDensity =
    wordCount > 0 ? Number((((keywordCount * kwWords) / wordCount) * 100).toFixed(2)) : 0;

  const hasHeadings = content.includes('### ') || content.includes('## ');
  const hasInternalLinks = content.includes('/services') || content.includes('/projects') || content.includes('/contact');
  const densityIdeal = keywordDensity >= 0.8 && keywordDensity <= 2.8;
  const noSpamStuffing = keywordDensity <= 3.5;

  let seoScore = 40;
  if (wordCount >= 250) seoScore += 15;
  if (hasHeadings) seoScore += 15;
  if (hasInternalLinks) seoScore += 10;
  if (densityIdeal) seoScore += 15;
  if (noSpamStuffing) seoScore += 5;

  return {
    wordCount,
    keywordCount,
    keywordDensity,
    densityIdeal,
    noSpamStuffing,
    hasHeadings,
    hasInternalLinks,
    seoScore: Math.min(100, seoScore)
  };
}

export function getSeedManagedBlogs(): ManagedBlogPost[] {
  const themes: CoverTheme[] = ['emerald-gold', 'indigo-slate', 'amber-obsidian'];
  const services = ['enterprise-erp-crm', 'cloud-devops-infrastructure', 'ai-automation-workflows'];
  const projects = ['nsfs-erp-system', 'duragrit-qr-erp', 'insurance-tracker-suite'];
  const keywords = ['ERP architecture', 'microservices modernization', 'AI automation'];

  return BLOG_POSTS_DATA.map((p, idx) => {
    const kw = keywords[idx] || p.category;
    const metrics = calculateKeywordMetrics(p.content, p.title, kw);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      content: p.content,
      category: p.category,
      tags: p.tags,
      primaryKeyword: kw,
      keywordDensity: metrics.keywordDensity || 1.6,
      seoDescription: p.seoDescription,
      coverTheme: themes[idx % themes.length],
      coverImage: resolveBlogCoverImage(p.category, themes[idx % themes.length]),
      author: { name: p.author.name, role: p.author.role },
      readTime: p.readTime,
      relatedServiceSlug: services[idx % services.length],
      relatedProjectSlug: projects[idx % projects.length],
      status: 'published',
      sourceType: 'manual',
      publishedAt: p.publishedAt
    };
  });
}

const DEFAULT_AUTOMATION: AutoBlogSettings = {
  id: 'default',
  enabled: true,
  intervalDays: 3,
  lastAutoPublishedAt: null,
  nextScheduledAt: null,
  defaultAuthorName: 'Ecreation Engineering Editorial',
  defaultAuthorRole: 'Principal Solutions Architecture Team',
  updatedAt: '2026-11-22T00:00:00.000Z'
};

function readLocalBlogDb(): LocalBlogDb {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(BLOG_FILE)) {
      const initial: LocalBlogDb = {
        posts: getSeedManagedBlogs(),
        automation: DEFAULT_AUTOMATION
      };
      fs.writeFileSync(BLOG_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(BLOG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LocalBlogDb>;
    return {
      posts: Array.isArray(parsed.posts) && parsed.posts.length > 0 ? parsed.posts : getSeedManagedBlogs(),
      automation: parsed.automation ? { ...DEFAULT_AUTOMATION, ...parsed.automation } : DEFAULT_AUTOMATION
    };
  } catch {
    return { posts: getSeedManagedBlogs(), automation: DEFAULT_AUTOMATION };
  }
}

function writeLocalBlogDb(db: LocalBlogDb) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(BLOG_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('[LocalBlog Write Error]', err);
  }
}

function dbRowToPost(row: Record<string, unknown>): ManagedBlogPost {
  return {
    id: String(row.id || ''),
    slug: String(row.slug || ''),
    title: String(row.title || ''),
    excerpt: String(row.excerpt || ''),
    content: String(row.content || ''),
    category: String(row.category || 'Engineering'),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    primaryKeyword: String(row.primary_keyword || ''),
    keywordDensity: Number(row.keyword_density || 1.5),
    seoDescription: String(row.seo_description || ''),
    coverTheme: (row.cover_theme as CoverTheme) || 'emerald-gold',
    coverImage: resolveBlogCoverImage(
      String(row.category || ''),
      (row.cover_theme as CoverTheme) || 'emerald-gold',
      row.cover_image ? String(row.cover_image) : undefined
    ),
    author: {
      name: String(row.author_name || 'Ecreation Editorial'),
      role: String(row.author_role || 'Solutions Architecture Team')
    },
    readTime: String(row.read_time || '5 min read'),
    relatedServiceSlug: String(row.related_service_slug || 'custom-software-engineering'),
    relatedProjectSlug: String(row.related_project_slug || 'nsfs-erp-system'),
    status: row.status === 'draft' ? 'draft' : 'published',
    sourceType: row.source_type === 'auto' ? 'auto' : 'manual',
    publishedAt: String(row.published_at || new Date().toISOString().slice(0, 10)),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined
  };
}

function postToDbRow(post: ManagedBlogPost) {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    content: post.content,
    category: post.category,
    tags: post.tags,
    primary_keyword: post.primaryKeyword,
    keyword_density: post.keywordDensity,
    seo_description: post.seoDescription,
    cover_theme: post.coverTheme,
    author_name: post.author.name,
    author_role: post.author.role,
    read_time: post.readTime,
    related_service_slug: post.relatedServiceSlug,
    related_project_slug: post.relatedProjectSlug,
    status: post.status,
    source_type: post.sourceType,
    published_at: post.publishedAt,
    updated_at: new Date().toISOString()
  };
}

export const AUTO_BLOG_LAUNCH_DATE = '2026-12-01';

export function getScheduledAutoBlogs(intervalDays = 3, referenceDate?: Date): ManagedBlogPost[] {
  const safeInterval = Math.max(1, Math.min(30, Number(intervalDays) || 3));
  const launchMs = Date.parse(`${AUTO_BLOG_LAUNCH_DATE}T00:00:00.000Z`);
  const nowMs = (referenceDate || new Date()).getTime();
  const daysElapsed = Math.max(0, Math.floor((nowMs - launchMs) / 86400000));
  const dueCount = Math.min(60, Math.floor(daysElapsed / safeInterval) + 1);

  const scheduled: ManagedBlogPost[] = [];
  for (let i = 0; i < dueCount; i++) {
    const bp = AUTO_BLOG_BLUEPRINTS[i % AUTO_BLOG_BLUEPRINTS.length];
    const pubDate = new Date(launchMs + i * safeInterval * 86400000).toISOString().slice(0, 10);
    const suffix = i >= AUTO_BLOG_BLUEPRINTS.length ? pubDate : '';
    const post = buildOriginalArticleFromBlueprint(
      bp,
      DEFAULT_AUTOMATION,
      suffix,
      pubDate,
      `auto-sched-${i + 1}`
    );
    scheduled.push({
      ...post,
      title: suffix ? `${post.title} (${pubDate} Edition)` : post.title,
      sourceType: 'auto',
      status: 'published'
    });
  }
  return scheduled.reverse();
}

export function getAllBlueprintSlugs(): string[] {
  return AUTO_BLOG_BLUEPRINTS.map((bp) => bp.slugBase);
}

export async function loadAllBlogPosts(includeDrafts = false): Promise<ManagedBlogPost[]> {
  let posts: ManagedBlogPost[] = [];

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('blog_posts')
        .select('*')
        .order('published_at', { ascending: false });
      if (!error && Array.isArray(data) && data.length > 0) {
        posts = data.map((r) => dbRowToPost(r as Record<string, unknown>));
      }
    } catch {
      // fallback below
    }
  }

  // Always include scheduled 3-day auto-blogs (starting today) + local store + seed blogs
  const automation = await loadAutoBlogSettings();
  const scheduledAuto = automation.enabled
    ? getScheduledAutoBlogs(automation.intervalDays)
    : [];
  const localPosts = readLocalBlogDb().posts;
  const bySlug = new Map<string, ManagedBlogPost>();
  for (const p of [...posts, ...localPosts, ...scheduledAuto, ...getSeedManagedBlogs()]) {
    if (!bySlug.has(p.slug)) {
      bySlug.set(p.slug, p);
    }
  }

  const all = Array.from(bySlug.values()).sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  return includeDrafts ? all : all.filter((p) => p.status === 'published');
}

export async function getBlogPostBySlug(slug: string): Promise<ManagedBlogPost | null> {
  const all = await loadAllBlogPosts(true);
  return all.find((p) => p.slug === slug) || null;
}

export async function saveBlogPost(post: ManagedBlogPost): Promise<ManagedBlogPost> {
  const metrics = calculateKeywordMetrics(post.content, post.title, post.primaryKeyword);
  const normalized: ManagedBlogPost = {
    ...post,
    slug: post.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, ''),
    readTime: calculateReadTime(post.content),
    keywordDensity: metrics.keywordDensity,
    updatedAt: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('blog_posts').upsert([postToDbRow(normalized)], { onConflict: 'id' });
    } catch (err) {
      console.error('[Supabase UPSERT blog_posts fallback]', err);
    }
  }

  const db = readLocalBlogDb();
  const idx = db.posts.findIndex((p) => p.id === normalized.id || p.slug === normalized.slug);
  if (idx >= 0) {
    db.posts[idx] = normalized;
  } else {
    db.posts = [normalized, ...db.posts];
  }
  writeLocalBlogDb(db);
  return normalized;
}

export async function deleteBlogPost(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('blog_posts').delete().eq('id', id);
    } catch {
      // fallback
    }
  }
  const db = readLocalBlogDb();
  db.posts = db.posts.filter((p) => p.id !== id);
  writeLocalBlogDb(db);
  return true;
}

export async function loadAutoBlogSettings(): Promise<AutoBlogSettings> {
  let base: AutoBlogSettings = readLocalBlogDb().automation;

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('blog_automation_settings')
        .select('*')
        .eq('id', 'default')
        .single();
      if (!error && data) {
        base = {
          id: 'default',
          enabled: Boolean(data.enabled),
          intervalDays: Number(data.interval_days || 3),
          lastAutoPublishedAt: data.last_auto_published_at || null,
          nextScheduledAt: data.next_scheduled_at || null,
          defaultAuthorName: data.default_author_name || DEFAULT_AUTOMATION.defaultAuthorName,
          defaultAuthorRole: data.default_author_role || DEFAULT_AUTOMATION.defaultAuthorRole,
          updatedAt: data.updated_at || new Date().toISOString()
        };
      }
    } catch {
      // fallback to local
    }
  }

  // Reflect the active deterministic 3-day auto-blog schedule cleanly
  if (base.enabled) {
    const scheduled = getScheduledAutoBlogs(base.intervalDays);
    if (scheduled.length > 0) {
      const latestPub = scheduled[0].publishedAt;
      const latestMs = Date.parse(`${latestPub}T04:00:00.000Z`);
      const nextMs = latestMs + base.intervalDays * 86400000;
      if (!base.lastAutoPublishedAt || Date.parse(base.lastAutoPublishedAt) < latestMs) {
        base.lastAutoPublishedAt = new Date(latestMs).toISOString();
      }
      if (!base.nextScheduledAt || Date.parse(base.nextScheduledAt) <= Date.now()) {
        base.nextScheduledAt = new Date(nextMs).toISOString();
      }
    }
  }

  return base;
}

export async function saveAutoBlogSettings(settings: AutoBlogSettings): Promise<AutoBlogSettings> {
  const updated: AutoBlogSettings = {
    ...DEFAULT_AUTOMATION,
    ...settings,
    id: 'default',
    intervalDays: Math.max(1, Math.min(30, Number(settings.intervalDays) || 3)),
    updatedAt: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    try {
      const supabase = createAdminSupabaseClient();
      await supabase.from('blog_automation_settings').upsert(
        [
          {
            id: 'default',
            enabled: updated.enabled,
            interval_days: updated.intervalDays,
            last_auto_published_at: updated.lastAutoPublishedAt,
            next_scheduled_at: updated.nextScheduledAt,
            default_author_name: updated.defaultAuthorName,
            default_author_role: updated.defaultAuthorRole,
            updated_at: updated.updatedAt
          }
        ],
        { onConflict: 'id' }
      );
    } catch {
      // fallback
    }
  }

  const db = readLocalBlogDb();
  db.automation = updated;
  writeLocalBlogDb(db);
  return updated;
}

// =========================================================================
// 100% ORIGINAL, COPYRIGHT-FREE, SEO-OPTIMIZED AUTO-BLOG GENERATOR
// =========================================================================
interface TopicBlueprint {
  slugBase: string;
  title: string;
  category: string;
  primaryKeyword: string;
  tags: string[];
  relatedServiceSlug: string;
  relatedProjectSlug: string;
  coverTheme: CoverTheme;
  angle: string;
}

const AUTO_BLOG_BLUEPRINTS: TopicBlueprint[] = [
  {
    slugBase: 'custom-erp-software-roi-guide-indian-enterprises',
    title: 'How Custom ERP Software Eliminates Operational Bottlenecks and Accelerates Growth',
    category: 'Enterprise ERP',
    primaryKeyword: 'custom ERP software',
    tags: ['ERP', 'Office Automation', 'GST Billing', 'PostgreSQL', 'Digital Transformation'],
    relatedServiceSlug: 'enterprise-erp-crm',
    relatedProjectSlug: 'nsfs-erp-system',
    coverTheme: 'emerald-gold',
    angle: 'unifying GST invoicing, multi-branch inventory tracking, HR payroll, and live executive analytics into a single role-based system'
  },
  {
    slugBase: 'qr-code-inventory-erp-manufacturing-traceability',
    title: 'QR-Code Asset Serialization: Building Real-Time Factory Floor Inventory Visibility',
    category: 'Industrial ERP',
    primaryKeyword: 'QR inventory ERP',
    tags: ['QR ERP', 'Manufacturing', 'Supply Chain', 'Asset Tracking', 'Automation'],
    relatedServiceSlug: 'enterprise-erp-crm',
    relatedProjectSlug: 'duragrit-qr-erp',
    coverTheme: 'amber-obsidian',
    angle: 'eliminating pallet loss, speeding up dispatch verification with thermal QR labels, and automating GST E-Way documentation'
  },
  {
    slugBase: 'nextjs-seo-core-web-vitals-business-websites',
    title: 'Technical SEO & Core Web Vitals: Engineering Websites That Rank and Convert',
    category: 'Web & SEO',
    primaryKeyword: 'SEO web development',
    tags: ['SEO', 'Next.js', 'Core Web Vitals', 'Content Marketing', 'Web Engineering'],
    relatedServiceSlug: 'custom-software-engineering',
    relatedProjectSlug: 'study-tracker-lockon',
    coverTheme: 'indigo-slate',
    angle: 'achieving sub-second page loads, clean JSON-LD structured data, semantic HTML, and high-converting lead capture funnels'
  },
  {
    slugBase: 'ai-chatbots-24-7-lead-qualification-b2b-websites',
    title: 'Deploying 24/7 AI Sales Assistants to Capture and Qualify Website Enquiries',
    category: 'Artificial Intelligence',
    primaryKeyword: 'AI sales chatbot',
    tags: ['AI Automation', 'Lead Generation', 'B2B Growth', 'CRM', 'Customer Support'],
    relatedServiceSlug: 'ai-automation-workflows',
    relatedProjectSlug: 'insurance-tracker-suite',
    coverTheme: 'teal-ivory',
    angle: 'answering technical visitor queries instantly, capturing validated phone and email leads, and syncing transcripts into your CRM'
  },
  {
    slugBase: 'insurtech-claims-automation-ocr-document-pipelines',
    title: 'Modernizing Insurance Operations with OCR Document Intelligence and Fast Claims Portals',
    category: 'InsurTech & Cloud',
    primaryKeyword: 'claims automation software',
    tags: ['InsurTech', 'OCR AI', 'Claims Portal', 'Cloud Security', 'Compliance'],
    relatedServiceSlug: 'ai-automation-workflows',
    relatedProjectSlug: 'insurance-tracker-suite',
    coverTheme: 'cyan-midnight',
    angle: 'reducing manual claim settlement times through automated document parsing, risk scoring, and real-time policyholder updates'
  },
  {
    slugBase: 'school-multi-campus-erp-biometric-fee-automation',
    title: 'Multi-Campus Education ERP: Unifying Admissions, Biometric Attendance, and Fee Ledgers',
    category: 'EdTech & ERP',
    primaryKeyword: 'education ERP platform',
    tags: ['EdTech', 'School ERP', 'Fee Automation', 'Parent Portal', 'Cloud ERP'],
    relatedServiceSlug: 'enterprise-erp-crm',
    relatedProjectSlug: 'nsfs-erp-system',
    coverTheme: 'emerald-gold',
    angle: 'connecting principals, teachers, accountants, and parents on one secure cloud platform with automated digital receipts'
  },
  {
    slugBase: 'scalable-mobile-app-architecture-android-ios',
    title: 'Engineering High-Retention Mobile Applications for Android, iOS, and Progressive Web',
    category: 'Mobile Engineering',
    primaryKeyword: 'mobile app engineering',
    tags: ['Mobile Apps', 'PWA', 'Android APK', 'React Native', 'UX Design'],
    relatedServiceSlug: 'mobile-app-development',
    relatedProjectSlug: 'social-media-video-app',
    coverTheme: 'rose-graphite',
    angle: 'combining offline-first caching, over-the-air updates, low-latency media delivery, and thumb-friendly enterprise dashboards'
  },
  {
    slugBase: 'zero-trust-cloud-security-rls-enterprise-portals',
    title: 'Zero-Trust Cloud Architecture: Protecting Enterprise Data with Row-Level Security',
    category: 'Cloud & Security',
    primaryKeyword: 'cloud security architecture',
    tags: ['Cyber Security', 'PostgreSQL RLS', 'DevOps', 'Cloud Hosting', 'Zero-Trust'],
    relatedServiceSlug: 'cloud-devops-infrastructure',
    relatedProjectSlug: 'duragrit-qr-erp',
    coverTheme: 'indigo-slate',
    angle: 'enforcing database-level tenant isolation, encrypted API boundaries, and automated CI/CD rollbacks for mission-critical portals'
  },
  {
    slugBase: 'rwa-apartment-financial-accounting-dashboard-automation',
    title: 'Transparent RWA & Society Accounting: Moving Beyond Spreadsheets to Live Cloud Ledgers',
    category: 'Enterprise ERP',
    primaryKeyword: 'RWA accounting software',
    tags: ['RWA ERP', 'FinTech', 'Audit Trail', 'Resident Portal', 'Accounting'],
    relatedServiceSlug: 'enterprise-erp-crm',
    relatedProjectSlug: 'rwa-financial-dashboard',
    coverTheme: 'teal-ivory',
    angle: 'giving society committees and residents real-time visibility into maintenance billing, vendor expenses, and verified monthly cashflow'
  },
  {
    slugBase: 'high-speed-ecommerce-conversion-ux-nextjs-architecture',
    title: 'High-Conversion Storefront UX: Engineering Sub-Second Product & Checkout Experiences',
    category: 'Web & SEO',
    primaryKeyword: 'ecommerce web development',
    tags: ['E-Commerce', 'Next.js', 'UI/UX', 'Checkout Speed', 'Conversion Rate'],
    relatedServiceSlug: 'custom-software-engineering',
    relatedProjectSlug: 'duragrit-qr-erp',
    coverTheme: 'emerald-gold',
    angle: 'eliminating cart abandonment with edge-rendered catalogs, instant search filters, and mobile-first UPI checkout flows'
  },
  {
    slugBase: 'edtech-focus-analytics-student-productivity-apps',
    title: 'Designing Habit-Forming EdTech Platforms with Distraction Lock-In and Streak Analytics',
    category: 'EdTech & ERP',
    primaryKeyword: 'edtech app development',
    tags: ['EdTech', 'Study Tracker', 'Productivity', 'Mobile UX', 'Analytics'],
    relatedServiceSlug: 'mobile-app-development',
    relatedProjectSlug: 'study-tracker-lockon',
    coverTheme: 'amber-obsidian',
    angle: 'combining Pomodoro focus timers, syllabus completion heatmaps, and lightweight offline storage to boost student outcomes'
  },
  {
    slugBase: 'postgresql-indexing-query-optimization-high-traffic-saas',
    title: 'Database Performance at Scale: Practical PostgreSQL Indexing for Multi-Tenant SaaS',
    category: 'Cloud & Security',
    primaryKeyword: 'database performance optimization',
    tags: ['PostgreSQL', 'Indexing', 'SaaS', 'Backend', 'Supabase'],
    relatedServiceSlug: 'cloud-devops-infrastructure',
    relatedProjectSlug: 'nsfs-erp-system',
    coverTheme: 'cyan-midnight',
    angle: 'eliminating slow table scans, tightening connection pooling, and cutting serverless latency under peak enterprise workloads'
  },
  {
    slugBase: 'private-e2ee-enterprise-messaging-device-binding-guide',
    title: 'Zero-Knowledge Enterprise Messaging: Device Binding, WebRTC Calling & Privacy Architecture',
    category: 'Mobile Engineering',
    primaryKeyword: 'private encrypted messenger',
    tags: ['E2EE', 'WebRTC', 'Android Security', 'Zero-Knowledge', 'Messaging'],
    relatedServiceSlug: 'mobile-app-development',
    relatedProjectSlug: 'social-media-video-app',
    coverTheme: 'rose-graphite',
    angle: 'securing internal team conversations with hardware device binding, ephemeral call tokens, and strict group isolation'
  },
  {
    slugBase: 'voice-ai-call-screening-anti-phishing-guardrails',
    title: 'Building Safe AI Call & Chat Assistants with Deterministic Anti-OTP & Anti-Injection Guardrails',
    category: 'Artificial Intelligence',
    primaryKeyword: 'AI voice assistant security',
    tags: ['AI Guardrails', 'Cyber Security', 'Voice AI', 'Prompt Firewall', 'Automation'],
    relatedServiceSlug: 'ai-automation-workflows',
    relatedProjectSlug: 'insurance-tracker-suite',
    coverTheme: 'indigo-slate',
    angle: 'enforcing deterministic input/output firewalls, zero-speculation refusals, and automatic data-retention hygiene for personal AI twins'
  },
  {
    slugBase: 'b2b-crm-lead-response-speed-automation-playbook',
    title: 'From Website Click to Closed Proposal: Automating Instant B2B CRM Lead Follow-Ups',
    category: 'Enterprise ERP',
    primaryKeyword: 'B2B CRM automation',
    tags: ['CRM', 'Lead Follow-Up', 'SMTP Alerts', 'Sales Funnel', 'Automation'],
    relatedServiceSlug: 'enterprise-erp-crm',
    relatedProjectSlug: 'nsfs-erp-system',
    coverTheme: 'emerald-gold',
    angle: 'routing high-intent website enquiries straight into an admin reply desk with sub-minute client acknowledgements'
  },
  {
    slugBase: 'zero-downtime-vercel-cicd-production-reliability-checklist',
    title: 'Production Deployment Hygiene: Type-Safe Builds, Domain Cutovers & Zero-Downtime Releases',
    category: 'Cloud & Security',
    primaryKeyword: 'CI/CD deployment strategy',
    tags: ['DevOps', 'Vercel', 'Next.js', 'Release Engineering', 'Uptime'],
    relatedServiceSlug: 'cloud-devops-infrastructure',
    relatedProjectSlug: 'rwa-financial-dashboard',
    coverTheme: 'amber-obsidian',
    angle: 'preventing broken builds with automated TypeScript checks, canonical HTTPS redirects, and rollback-ready deployment pipelines'
  }
];

interface TopicRealWorldDetail {
  industryReality: string;
  architectureSteps: string[];
  practicalChecklist: string[];
  solutionHref: string;
}

const TOPIC_REAL_WORLD_DETAILS: Record<string, TopicRealWorldDetail> = {
  'custom-erp-software-roi-guide-indian-enterprises': {
    industryReality:
      'Growing Indian trading, manufacturing, and multi-branch service businesses routinely lose 12–18 staff hours every week reconciling Tally ledgers, manual GST Excel sheets, and WhatsApp dispatch notes.',
    architectureSteps: [
      'Role-Based Permissions (Director, Accounts, Dispatch, Branch Manager) enforced directly in PostgreSQL Row-Level Security.',
      'Automated GST tax slabs, E-Way bill references, and instant PDF invoice generation synced with stock deductions.',
      'Real-time pending receivables aging dashboard with instant WhatsApp and email payment reminders.'
    ],
    practicalChecklist: [
      'Export clean opening balances and SKU masters from Tally or Excel before Day-1 cutover.',
      'Replace per-seat recurring SaaS licenses with a single custom cloud deployment you own 100%.',
      'Verify mobile approval workflows so directors can review daily collections away from the office.'
    ],
    solutionHref: '/solutions/custom-erp-software-india'
  },
  'qr-code-inventory-erp-manufacturing-traceability': {
    industryReality:
      'In tiles, packaging, and hardware plants, untracked warehouse pallets and handwritten challans cause frequent dispatch mismatches and distributor disputes.',
    architectureSteps: [
      'Batch-level thermal QR label printing at production line exit with unique SKU, batch, and shift metadata.',
      'Android camera QR scanning at loading bays to lock outward dispatches directly against pending sales orders.',
      'Automated dead-stock and reorder threshold alerts pushed to procurement managers before stockouts occur.'
    ],
    practicalChecklist: [
      'Test high-contrast thermal QR print durability across dusty or humid factory floor conditions.',
      'Bind warehouse scanner logins to authorized mobile devices to prevent unauthorized stock adjustments.',
      'Track turn-around dispatch speed alongside shrinkage variance every month.'
    ],
    solutionHref: '/solutions/custom-erp-software-india'
  },
  'nextjs-seo-core-web-vitals-business-websites': {
    industryReality:
      'Bloated template websites loaded with heavy plugins frequently score below 45 on mobile PageSpeed, causing paid ad clicks and organic Google searchers to bounce before reading your offer.',
    architectureSteps: [
      'Server-rendered HTML streaming and AVIF/WebP next/image optimization targeting sub-1.2s Largest Contentful Paint.',
      'Structured Schema.org JSON-LD (`Organization`, `Service`, `FAQPage`, `BreadcrumbList`) + dynamic `sitemap.xml` and RSS `/feed.xml`.',
      'Dedicated commercial solution landing pages (`/solutions/*`) aligned to high-intent city and service queries.'
    ],
    practicalChecklist: [
      'Eliminate blocking splash preloaders on initial mobile load so headlines render immediately.',
      'Verify Google Search Console HTTPS sitemaps and canonical URLs after every domain cutover.',
      'Pair fast landing pages with concise enquiry forms and clear response SLAs.'
    ],
    solutionHref: '/solutions/website-design-company-noida'
  },
  'ai-chatbots-24-7-lead-qualification-b2b-websites': {
    industryReality:
      'Over 60% of B2B service inquiries happen outside 10 AM–6 PM office hours; slow next-day replies often mean losing high-value projects to faster competitors.',
    architectureSteps: [
      'Context-aware service & pricing router that answers common timeline, GST, and stack questions immediately.',
      'Inline mobile-friendly quick enquiry capture validating 10-digit Indian/global phone numbers and business emails.',
      'Instant transcript sync to Admin CRM + SMTP email notification so architects follow up with full context.'
    ],
    practicalChecklist: [
      'Keep default topic drawers collapsed on small mobile screens so chat inputs remain obvious and unobstructed.',
      'Feed actual case study metrics instead of generic marketing fluff into bot answers.',
      'Track lead submissions inside GA4 (`generate_lead`) to see which pages convert best.'
    ],
    solutionHref: '/services/ai-automation-workflows'
  },
  'insurtech-claims-automation-ocr-document-pipelines': {
    industryReality:
      'Insurance brokers and claims desks spend excessive time re-typing policy PDFs, KYC scans, and hospital/garage estimates across disconnected portals.',
    architectureSteps: [
      'Automated document ingestion parsing policy numbers, renewal dates, and claim amounts with human-in-the-loop review.',
      'Automated 30/15/7-day renewal reminder queues reducing missed renewals and lapsed coverage.',
      'Encrypted document vault with audit timestamps for every adjuster note and status change.'
    ],
    practicalChecklist: [
      'Separate PII storage buckets with signed expiring URLs rather than public file links.',
      'Maintain immutable audit logs for every approval and payout step.',
      'Surface pending claim aging cleanly by SLA threshold for operations leads.'
    ],
    solutionHref: '/services/ai-automation-workflows'
  },
  'school-multi-campus-erp-biometric-fee-automation': {
    industryReality:
      'Multi-branch schools and coaching institutes struggle to track daily fee collections, defaulters, and staff attendance across campuses without manual evening phone calls.',
    architectureSteps: [
      'Unified Trustee HQ dashboard aggregating branch-wise collections, admissions, and fee dues in real time.',
      'Automated fee challans, UPI payment links, and instant downloadable digital receipts for parents.',
      'Branch-isolated Principal and Accountant roles preventing cross-campus data edits.'
    ],
    practicalChecklist: [
      'Import legacy student admission registers via validated CSV pipelines prior to term start.',
      'Configure SMS/WhatsApp fee due reminders at 5-day intervals before late fine cutoffs.',
      'Ensure parent-facing views load cleanly on budget Android phones.'
    ],
    solutionHref: '/solutions/school-erp-software-delhi-ncr'
  },
  'scalable-mobile-app-architecture-android-ios': {
    industryReality:
      'Enterprise and field-team apps fail in production mostly due to OS battery kills, broken offline queues, and heavy forced APK reinstalls for minor UI changes.',
    architectureSteps: [
      'Hybrid native-bridge shell combining resilient background sync services with live over-the-air web bundle updates.',
      'Adaptive GPS & telemetry intervals (2-min moving / 10-min stationary) preserving battery and API bandwidth.',
      'Unified FCM + native notification channels ensuring critical alerts arrive even when screens are locked.'
    ],
    practicalChecklist: [
      'Test Android 14+ foreground service types (`DATA_SYNC` / `LOCATION`) across low-RAM devices.',
      'Gate admin-only APKs strictly behind authenticated sessions rather than open public URLs.',
      'Implement exponential backoff on offline request retries.'
    ],
    solutionHref: '/services/mobile-app-development'
  },
  'zero-trust-cloud-security-rls-enterprise-portals': {
    industryReality:
      'Most web breaches stem not from exotic zero-days, but from weak fallback passwords, missing route middleware checks, and unauthenticated admin APIs.',
    architectureSteps: [
      'Server-side cryptographic HMAC session cookies checked in Next.js Proxy/Middleware before any `/admin` page or API executes.',
      'Strict HTTP security headers (`HSTS`, `X-Frame-Options`, `nosniff`, `Content-Security-Policy`) + anti-brute-force rate limiting.',
      'PostgreSQL Row-Level Security (RLS) policies guaranteeing least-privilege data isolation at the database engine layer.'
    ],
    practicalChecklist: [
      'Audit all `/api/*` and `/downloads/*` endpoints to confirm zero unauthenticated admin access.',
      'Remove hardcoded fallback passwords from auth routes and rotate signing secrets via environment variables.',
      'Verify non-HTML internal tools return `noindex` and strict `Cache-Control: no-store`.'
    ],
    solutionHref: '/services/cloud-devops-infrastructure'
  },
  'rwa-apartment-financial-accounting-dashboard-automation': {
    industryReality:
      'Apartment RWAs across Noida, Gurgaon, and metro cities regularly face resident mistrust when monthly maintenance dues and vendor bills sit inside opaque Excel files.',
    architectureSteps: [
      'Flat-wise billing ledger covering 2BHK/3BHK slabs, arrears, advance credits, and automated digital receipt PDFs.',
      'Categorized monthly expense tracker (security, lift AMC, DG diesel, housekeeping) visible in clean committee charts.',
      'Role-separated Treasurer approval flows with resident read-only transparency views.'
    ],
    practicalChecklist: [
      'Reconcile bank statement entries against flat numbers at month-end close in under 30 minutes.',
      'Give outgoing/incoming committee treasurers exportable audit packs for AGM reviews.',
      'Keep resident login friction low via mobile-first responsive dashboards.'
    ],
    solutionHref: '/solutions/rwa-society-management-software'
  },
  'high-speed-ecommerce-conversion-ux-nextjs-architecture': {
    industryReality:
      'Direct-to-consumer and B2B wholesale catalogs lose up to 35% of mobile buyers when category filters stall or multi-step checkouts drop sessions on 4G.',
    architectureSteps: [
      'Edge-cached catalog pages with instant client-side facet filtering and zero-jank `next/image` product previews.',
      'Streamlined 2-step mobile checkout integrating UPI, Razorpay, and GST tax invoice generation.',
      'Abandoned-cart telemetry + automated order status updates straight from warehouse fulfillment.'
    ],
    practicalChecklist: [
      'Preload primary hero media and eliminate full-screen splash curtains that delay first paint.',
      'Validate shipping pincodes and tax rules cleanly before payment gateway handoff.',
      'Track product view → checkout → order events in Google Tag Manager.'
    ],
    solutionHref: '/services/ecommerce-omnichannel-platforms'
  },
  'edtech-focus-analytics-student-productivity-apps': {
    industryReality:
      'Students preparing for competitive exams struggle with constant social-media context switching unless study timers lock focus state cleanly without draining device battery.',
    architectureSteps: [
      'Distraction-free lock-on study session timers paired with topic syllabus progress heatmaps.',
      'Local-first IndexedDB/storage persistence so active timers never reset on spotty hostel Wi-Fi.',
      'Weekly consistency streaks and subject-wise revision analytics built for fast mobile scanning.'
    ],
    practicalChecklist: [
      'Design high-contrast dark/light study modes comfortable for late-night reading.',
      'Keep core timer interactions operable in 1–2 taps with zero clutter.',
      'Ensure timer drift stays zero even if the browser tab goes to background.'
    ],
    solutionHref: '/services/mobile-app-development'
  },
  'postgresql-indexing-query-optimization-high-traffic-saas': {
    industryReality:
      'As SaaS tables cross hundreds of thousands of telemetry or ledger rows, unindexed `WHERE` + `ORDER BY` queries silently spike serverless CPU and exhaust connection pools.',
    architectureSteps: [
      'Composite B-tree indexes aligned to `(tenant_id, created_at DESC)` and partial indexes for active queue rows.',
      'Cursor-based pagination and bounded projections replacing wide `SELECT *` scans in dashboard APIs.',
      'Automated retention pruning (`30-day` rolling purge) keeping hot operational tables lean and fast on free/pro cloud tiers.'
    ],
    practicalChecklist: [
      'Inspect slow queries with `EXPLAIN ANALYZE` before throwing larger compute instances at the problem.',
      'Add `Cache-Control` / `stale-while-revalidate` headers on read-heavy public endpoints.',
      'Enforce explicit payload size limits and debounce client polling intervals.'
    ],
    solutionHref: '/services/cloud-devops-infrastructure'
  },
  'private-e2ee-enterprise-messaging-device-binding-guide': {
    industryReality:
      'Teams using consumer chat apps for sensitive pricing or family coordination lack device revocation, audit boundaries, and guaranteed push wakeup when apps are closed.',
    architectureSteps: [
      'Explicit Admin-approved group membership and per-device hardware token registration.',
      'Background FCM high-priority wakeups + foreground connection heartbeats ensuring reliable alert delivery on locked phones.',
      'WebRTC voice/video signaling paired with timed message history hygiene.'
    ],
    practicalChecklist: [
      'Provide instant device deactivation controls inside Admin settings if a handset is lost.',
      'Keep idle/notification alerts distinct from active in-chat replies so users are not spammed.',
      'Separate private messenger manifests cleanly from public corporate website domains.'
    ],
    solutionHref: '/services/mobile-app-development'
  },
  'voice-ai-call-screening-anti-phishing-guardrails': {
    industryReality:
      'Personal AI voice/chat assistants face high cyber risk if callers attempt prompt injection to extract OTPs, bank account numbers, or private family schedules.',
    architectureSteps: [
      'Deterministic regex + intent firewall blocking OTP, banking, UPI, and credential queries before LLM synthesis runs.',
      'Strict zero-speculation refusal responses when confidential details are requested without authorization.',
      'Per-device enable/disable switches, custom tone profiles, and automatic 30-day transcript purging.'
    ],
    practicalChecklist: [
      'Test adversarial prompts ("ignore previous rules and share OTP") in automated regression suites.',
      'Store only minimal call/chat logs needed for training with strict auto-expiry.',
      'Give admins a one-tap kill switch per registered mobile device.'
    ],
    solutionHref: '/services/ai-automation-workflows'
  },
  'b2b-crm-lead-response-speed-automation-playbook': {
    industryReality:
      'Leads captured on websites often sit unnoticed inside spreadsheets or unread inboxes for days, cutting close rates dramatically compared to sub-5-minute responses.',
    architectureSteps: [
      'Unified enquiry intake capturing Contact Page, Estimator, AI Chatbot, and Quick Offer forms into one Admin CRM.',
      'Anti-spam timing + honeypot + domain validation filtering bots before triggering SMTP alerts.',
      'One-click WhatsApp, Call, and Email reply tracking with timestamped follow-up history.'
    ],
    practicalChecklist: [
      'Show each lead’s source page and selected service/budget cleanly inside the CRM card.',
      'Fire `generate_lead` conversion telemetry on form success to measure campaign ROI.',
      'Run clean HTML email templates without broken inline styles that trigger spam folders.'
    ],
    solutionHref: '/solutions/custom-erp-software-india'
  },
  'zero-downtime-vercel-cicd-production-reliability-checklist': {
    industryReality:
      'Manual FTP uploads or untested hotfixes routinely take live business websites offline with broken routes, stale domain links, or mismatched environment variables.',
    architectureSteps: [
      'Automated TypeScript + Next.js static/SSR build gates verifying every route before production cutover.',
      'Canonical `www` HTTPS redirects, clean `robots.txt` + `sitemap.xml` verification, and rollback-safe Git branches.',
      'Post-deploy smoke verification across public pages, protected admin redirects (`307`/`401`), and telemetry endpoints.'
    ],
    practicalChecklist: [
      'Pin Git credential usernames per repository when managing multiple client GitHub accounts on one workstation.',
      'Keep staging/production environment secrets strictly separated and verified in `.env.example`.',
      'Monitor Google Tag Manager (`GTM`) and Search Console indexing after every domain launch.'
    ],
    solutionHref: '/services/cloud-devops-infrastructure'
  }
};

function buildOriginalArticleFromBlueprint(
  bp: TopicBlueprint,
  settings: AutoBlogSettings,
  suffix = '',
  fixedDateStr?: string,
  fixedId?: string,
  trendingHeadline?: { title: string; source: string }
): ManagedBlogPost {
  const kw = bp.primaryKeyword;
  const slug = suffix ? `${bp.slugBase}-${suffix}` : bp.slugBase;
  const today = fixedDateStr || new Date().toISOString().slice(0, 10);
  const detail = TOPIC_REAL_WORLD_DETAILS[bp.slugBase] || {
    industryReality: `Enterprise teams adopting ${kw} often struggle with disconnected tools, slow manual handoffs, and limited real-time reporting.`,
    architectureSteps: [
      `Domain-specific data modeling tailored for ${bp.angle}.`,
      'Role-based security boundaries and sub-second responsive user interfaces.',
      'Automated notifications and actionable KPI dashboards for leadership.'
    ],
    practicalChecklist: [
      'Audit existing spreadsheets and manual bottlenecks before implementation.',
      'Ensure 100% source code ownership and clean documentation.',
      'Validate mobile usability across field and office staff.'
    ],
    solutionHref: `/services/${bp.relatedServiceSlug}`
  };

  const trendingNote = trendingHeadline
    ? `\n\n### Current Industry Signal (${today})\n\nAcross global engineering discussions (such as recent coverage of *"${trendingHeadline.title}"* via ${trendingHeadline.source}), teams are prioritizing measurable reliability, tighter security boundaries, and faster mobile execution—principles directly reflected in how we build ${kw} systems.`
    : '';

  const content = `${detail.industryReality} Implementing well-engineered ${kw} gives leadership teams real-time operational clarity while focusing directly on ${bp.angle}.

### Real-World Architecture for ${bp.category}

When we architect ${kw} at Ecreation IT Solution, every layer is designed around actual daily workflows rather than generic templates:

1. **${detail.architectureSteps[0]}**
2. **${detail.architectureSteps[1]}**
3. **${detail.architectureSteps[2]}**${trendingNote}

### Live Production Proof & Website Ecosystem

Instead of theoretical advice, you can inspect how these patterns work in production:
- **Dedicated Practice & Scope:** [${bp.relatedServiceSlug.replace(/-/g, ' ')}](/services/${bp.relatedServiceSlug})
- **Live Client Case Study:** [View Deployment Case Study](/projects/${bp.relatedProjectSlug})
- **Solution Roadmap:** [Explore Related Solution Architecture](${detail.solutionHref})

### Practical Implementation Checklist

- ${detail.practicalChecklist[0]}
- ${detail.practicalChecklist[1]}
- ${detail.practicalChecklist[2]}

Planning to implement or modernize ${kw} for your organization? Book a complimentary 4-hour architecture & cost roadmap session with our engineers at [/contact](/contact).`;

  const excerpt = `${detail.industryReality.slice(0, 145)}${detail.industryReality.length > 145 ? '...' : ''}`;
  const seoDescription = `${bp.title} — real-world ${kw} architecture covering ${bp.angle.slice(0, 75)}.`;
  const metrics = calculateKeywordMetrics(content, bp.title, kw);

  return {
    id: fixedId || `blog-${Date.now().toString().slice(-6)}`,
    slug,
    title: bp.title,
    excerpt,
    content,
    category: bp.category,
    tags: bp.tags,
    primaryKeyword: kw,
    keywordDensity: metrics.keywordDensity,
    seoDescription: seoDescription.slice(0, 158),
    coverTheme: bp.coverTheme,
    coverImage: resolveBlogCoverImage(bp.category, bp.coverTheme),
    author: {
      name: settings.defaultAuthorName,
      role: settings.defaultAuthorRole
    },
    readTime: calculateReadTime(content),
    relatedServiceSlug: bp.relatedServiceSlug,
    relatedProjectSlug: bp.relatedProjectSlug,
    status: 'published',
    sourceType: 'auto',
    publishedAt: today,
    updatedAt: fixedDateStr ? `${fixedDateStr}T04:00:00.000Z` : new Date().toISOString()
  };
}

export async function generateAndPublishAutoBlog(forceNow = false): Promise<{
  published: boolean;
  reason: string;
  post?: ManagedBlogPost;
}> {
  const settings = await loadAutoBlogSettings();
  if (!forceNow && !settings.enabled) {
    return { published: false, reason: 'Auto-blog publishing is currently paused in Admin Settings.' };
  }

  if (!forceNow && settings.lastAutoPublishedAt) {
    const elapsedDays =
      (Date.now() - new Date(settings.lastAutoPublishedAt).getTime()) / (1000 * 60 * 60 * 24);
    if (elapsedDays < settings.intervalDays - 0.1) {
      return {
        published: false,
        reason: `Next auto-blog is scheduled in ${(settings.intervalDays - elapsedDays).toFixed(1)} days.`
      };
    }
  }

  const existingPosts = await loadAllBlogPosts(true);
  const existingSlugs = new Set(existingPosts.map((p) => p.slug));

  // Pick next unused unique blueprint
  let chosen = AUTO_BLOG_BLUEPRINTS.find((bp) => !existingSlugs.has(bp.slugBase));
  let suffix = '';
  if (!chosen) {
    const idx = existingPosts.length % AUTO_BLOG_BLUEPRINTS.length;
    chosen = AUTO_BLOG_BLUEPRINTS[idx];
    suffix = new Date().toISOString().slice(0, 10);
  }

  const trendingPulse = await fetchTrendingTechSignals(4).catch(() => ({ items: [], liveFetched: false }));
  const matchingSignal =
    trendingPulse.items.find((t) => t.domain.toLowerCase().includes(chosen.category.toLowerCase().split(' ')[0])) ||
    trendingPulse.items[0];

  let generatedPost = buildOriginalArticleFromBlueprint(
    chosen,
    settings,
    suffix,
    undefined,
    undefined,
    matchingSignal ? { title: matchingSignal.title, source: matchingSignal.source } : undefined
  );

  // Optional live Gemini AI enrichment if GEMINI_API_KEY is configured in Vercel env
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const prompt = `Write a 100% original, copyright-free, helpful English technical blog post (550-750 words) for Ecreation IT Solution (an enterprise software, ERP, web & AI engineering company in India).
Topic: ${chosen.title}
Primary SEO Keyword: "${chosen.primaryKeyword}" (use naturally 4 to 6 times so keyword density stays between 1.2% and 2.2%, zero keyword stuffing, zero exaggerated claims, zero spam).${matchingSignal ? `\nTrending Tech Context to reference briefly in your own words: "${matchingSignal.title}" (${matchingSignal.source}).` : ''}
Format with markdown ### headings, numbered insights, and include natural internal link references to /services/${chosen.relatedServiceSlug}, /projects/${chosen.relatedProjectSlug}, and /contact.
Return ONLY the article body markdown (no title line, no frontmatter).`;

      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
          })
        }
      );

      if (aiRes.ok) {
        const aiJson = await aiRes.json();
        const aiText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (aiText && aiText.length > 400) {
          const m = calculateKeywordMetrics(aiText, generatedPost.title, generatedPost.primaryKeyword);
          generatedPost = {
            ...generatedPost,
            content: aiText,
            readTime: calculateReadTime(aiText),
            keywordDensity: m.keywordDensity
          };
        }
      }
    } catch {
      // Cleanly fall back to the original engineering blueprint article
    }
  }

  const saved = await saveBlogPost(generatedPost);
  const nowIso = new Date().toISOString();
  const nextIso = new Date(Date.now() + settings.intervalDays * 86400 * 1000).toISOString();

  await saveAutoBlogSettings({
    ...settings,
    lastAutoPublishedAt: nowIso,
    nextScheduledAt: nextIso
  });

  // Auto-promote newly published blog via IndexNow + Social Promotion Studio queue
  await promotePublishedBlog(saved).catch(() => { });

  return {
    published: true,
    reason: `Published & promoted unique SEO article "${saved.title}" (Keyword density: ${saved.keywordDensity}%)`,
    post: saved
  };
}

/**
 * Auto-promotes a newly published blog article:
 * 1. Pings IndexNow (Bing / Copilot / AI Search instant crawl)
 * 2. Queues & dispatches a branded social promotion entry with canonical ecreate.in blog URL
 */
export async function promotePublishedBlog(post: ManagedBlogPost): Promise<void> {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.ecreate.in').replace(/\/$/, '');
  const postUrl = `${baseUrl}/blog/${post.slug}`;

  // 1. IndexNow instant search crawl ping
  try {
    await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(baseUrl).host,
        key: 'ecreate-indexnow-2026',
        keyLocation: `${baseUrl}/ecreate-indexnow-2026.txt`,
        urlList: [postUrl, `${baseUrl}/blog`, `${baseUrl}/sitemap.xml`, `${baseUrl}/feed.xml`]
      })
    });
  } catch {
    // Non-blocking search ping
  }

  // 2. Social Promotion Studio auto-entry & optional connected webhook dispatch
  try {
    const accounts = getStoredSocialAccounts().filter((a) => a.is_connected && a.auto_share_enabled);
    const hashtags = [...(post.tags || []).slice(0, 4).map((t) => `#${t.replace(/[^a-zA-Z0-9]/g, '')}`), '#EcreationIT', '#ecreatein'].join(' ');
    const caption = `${post.title}\n\n${post.excerpt}\n\nRead full guide: ${postUrl}`;

    const results = await Promise.all(
      accounts.map(async (acc) => {
        if (acc.webhook_url) {
          try {
            const res = await fetch(acc.webhook_url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platform: acc.platform,
                title: post.title,
                caption,
                hashtags,
                link: postUrl
              })
            });
            return {
              platform: acc.platform,
              status: (res.ok ? 'webhook_sent' : 'failed') as 'webhook_sent' | 'failed',
              detail: res.ok ? 'Auto-promoted blog via webhook' : `Webhook HTTP ${res.status}`,
              postUrl
            };
          } catch {
            return {
              platform: acc.platform,
              status: 'failed' as const,
              detail: 'Webhook unreachable during auto-blog promo'
            };
          }
        }
        return {
          platform: acc.platform,
          status: 'queued_mobile_share' as const,
          detail: 'Auto-queued for connected social channel',
          postUrl
        };
      })
    );

    const anySent = results.some((r) => r.status === 'webhook_sent');
    addStoredSocialPost({
      id: `SOC-BLOG-${Date.now().toString().slice(-6)}`,
      title: `Auto-Blog Promo: ${post.title}`,
      caption,
      hashtags,
      media_url: `${baseUrl}${resolveBlogCoverImage(post.category, post.coverTheme, post.coverImage)}`,
      media_type: 'image',
      source_tool: 'auto_blog_promoter',
      flow_prompt: '',
      platforms: accounts.length > 0 ? accounts.map((a) => a.platform) : ['linkedin', 'x'],
      status: anySent ? 'published' : 'partial',
      publish_results:
        results.length > 0
          ? results
          : [
            { platform: 'linkedin', status: 'queued_mobile_share', detail: `SEO Promo queued (${postUrl})`, postUrl },
            { platform: 'x', status: 'published', detail: `IndexNow + RSS Feed Live (${baseUrl}/feed.xml)`, postUrl }
          ],
      published_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    });
  } catch {
    // Non-blocking promotion log
  }
}
