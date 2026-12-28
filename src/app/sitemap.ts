import { MetadataRoute } from 'next';
import { SERVICES_DATA, PROJECTS_DATA, BLOG_POSTS_DATA } from '@/lib/data/seedData';
import { SEO_SOLUTIONS_DATA } from '@/lib/data/solutionsData';
import { getAllBlueprintSlugs } from '@/lib/blog/blogEngine';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.ecreate.in').replace(/\/$/, '');
  const allBlogs = BLOG_POSTS_DATA;

  // Derive latest freshness date dynamically from published projects & blogs (safe for Next.js Cache Components)
  const releaseTimestamps = [
    new Date('2026-12-28T00:00:00.000Z').getTime(),
    ...PROJECTS_DATA.map((p) => new Date(p.publishedAt).getTime()).filter((t) => !Number.isNaN(t)),
    ...allBlogs.map((b) => new Date(b.publishedAt).getTime()).filter((t) => !Number.isNaN(t)),
  ];
  const latestDate = new Date(Math.max(...releaseTimestamps));

  // Static public SEO routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}`, lastModified: latestDate, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${baseUrl}/services`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${baseUrl}/projects`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${baseUrl}/contact`, lastModified: latestDate, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${baseUrl}/about`, lastModified: latestDate, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${baseUrl}/blog`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/faq`, lastModified: latestDate, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/sla-security`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${baseUrl}/privacy-policy`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/terms`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/cookie-policy`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/refund-policy`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/disclaimer`, lastModified: latestDate, changeFrequency: 'yearly', priority: 0.4 },
  ];

  // Dynamic services
  const serviceRoutes: MetadataRoute.Sitemap = SERVICES_DATA.map((service) => ({
    url: `${baseUrl}/services/${service.slug}`,
    lastModified: latestDate,
    changeFrequency: 'monthly',
    priority: 0.9,
  }));

  // High-intent commercial SEO solution landing pages
  const solutionRoutes: MetadataRoute.Sitemap = SEO_SOLUTIONS_DATA.map((sol) => ({
    url: `${baseUrl}/solutions/${sol.slug}`,
    lastModified: latestDate,
    changeFrequency: 'monthly',
    priority: 0.92,
  }));

  // Dynamic portfolio case studies
  const projectRoutes: MetadataRoute.Sitemap = PROJECTS_DATA.map((project) => ({
    url: `${baseUrl}/projects/${project.slug}`,
    lastModified: new Date(project.publishedAt),
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  // Dynamic technical blog articles (manual + auto-published)
  const blogSlugs = new Set<string>([
    ...allBlogs.map((post) => post.slug),
    ...getAllBlueprintSlugs()
  ]);
  const blogRoutes: MetadataRoute.Sitemap = Array.from(blogSlugs).map((slug) => {
    const match = allBlogs.find((p) => p.slug === slug);
    return {
      url: `${baseUrl}/blog/${slug}`,
      lastModified: match ? new Date(match.publishedAt) : latestDate,
      changeFrequency: 'monthly',
      priority: 0.85,
    };
  });

  return [...staticRoutes, ...solutionRoutes, ...serviceRoutes, ...projectRoutes, ...blogRoutes];
}
