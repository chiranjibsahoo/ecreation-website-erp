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

export function resolveBlogCoverImage(
  category?: string,
  coverTheme?: CoverTheme,
  explicit?: string,
  slug?: string,
  title?: string
): string {
  // If Admin explicitly set a custom external/uploaded image URL or dynamic cover, keep it
  if (
    explicit &&
    explicit.trim() &&
    (explicit.startsWith('http://') ||
      explicit.startsWith('https://') ||
      explicit.startsWith('data:') ||
      explicit.startsWith('/api/blogs/cover'))
  ) {
    return explicit.trim();
  }

  // Generate a 100% unique, copyright-free themed editorial cover SVG per blog!
  const params = new URLSearchParams();
  params.set('slug', slug || explicit || category || 'ecreation-blog');
  if (title) params.set('title', title);
  if (category) params.set('category', category);
  if (coverTheme) params.set('theme', coverTheme);
  return `/api/blogs/cover?${params.toString()}`;
}
