import { MetadataRoute } from 'next';
import { SERVICES_DATA, PROJECTS_DATA, BLOG_POSTS_DATA } from '@/lib/data/seedData';
import { getAllBlueprintSlugs } from '@/lib/blog/blogEngine';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.ecreate.in').replace(/\/$/, '');
  const buildDate = new Date('2026-11-22T00:00:00.000Z');
  const allBlogs = BLOG_POSTS_DATA;

  // Static public SEO routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}`, lastModified: buildDate, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${baseUrl}/services`, lastModified: buildDate, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${baseUrl}/projects`, lastModified: buildDate, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${baseUrl}/contact`, lastModified: buildDate, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${baseUrl}/about`, lastModified: buildDate, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${baseUrl}/blog`, lastModified: buildDate, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/faq`, lastModified: buildDate, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/sla-security`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${baseUrl}/privacy-policy`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/terms`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/cookie-policy`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/refund-policy`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/disclaimer`, lastModified: buildDate, changeFrequency: 'yearly', priority: 0.4 },
  ];

  // Dynamic services
  const serviceRoutes: MetadataRoute.Sitemap = SERVICES_DATA.map((service) => ({
    url: `${baseUrl}/services/${service.slug}`,
    lastModified: buildDate,
    changeFrequency: 'monthly',
    priority: 0.9,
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
      lastModified: match ? new Date(match.publishedAt) : buildDate,
      changeFrequency: 'monthly',
      priority: 0.85,
    };
  });

  return [...staticRoutes, ...serviceRoutes, ...projectRoutes, ...blogRoutes];
}
