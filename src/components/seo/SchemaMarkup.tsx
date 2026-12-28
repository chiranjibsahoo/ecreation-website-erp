import React from 'react';
import { COMPANY_INFO } from '@/lib/data/seedData';

interface SchemaMarkupProps {
  type?: 'Organization' | 'WebSite' | 'Service' | 'Article' | 'FAQ';
  data?: Record<string, unknown>;
}

export const SchemaMarkup: React.FC<SchemaMarkupProps> = ({ type = 'Organization', data }) => {
  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: COMPANY_INFO.name,
    legalName: COMPANY_INFO.name,
    url: COMPANY_INFO.website,
    logo: `${COMPANY_INFO.website}/favicon.svg`,
    description: COMPANY_INFO.tagline,
    email: COMPANY_INFO.email,
    foundingDate: COMPANY_INFO.founded,
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Sector 62',
      addressLocality: 'Noida',
      addressRegion: 'Uttar Pradesh',
      postalCode: '201309',
      addressCountry: 'IN'
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: '28.6280',
      longitude: '77.3649'
    },
    areaServed: ['IN', 'US', 'GB', 'AE', 'Worldwide'],
    sameAs: [
      COMPANY_INFO.socials.linkedin,
      COMPANY_INFO.socials.github,
      COMPANY_INFO.socials.twitter
    ],
    priceRange: '$$'
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: COMPANY_INFO.name,
    url: COMPANY_INFO.website,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${COMPANY_INFO.website}/blog?q={search_term_string}`,
      'query-input': 'required name=search_term_string'
    }
  };

  let schemaToRender: Record<string, unknown> = organizationSchema;

  if (type === 'WebSite') {
    schemaToRender = websiteSchema;
  } else if (type === 'Article' && data) {
    schemaToRender = {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: String(data.title || ''),
      description: String(data.excerpt || ''),
      mainEntityOfPage: data.slug ? `${COMPANY_INFO.website}/blog/${String(data.slug)}` : `${COMPANY_INFO.website}/blog`,
      author: {
        '@type': 'Person',
        name: (data.author as { name?: string })?.name || 'Ecreation IT Solution'
      },
      publisher: {
        '@type': 'Organization',
        name: COMPANY_INFO.name,
        url: COMPANY_INFO.website
      },
      datePublished: String(data.publishedAt || ''),
      dateModified: String(data.updatedAt || data.publishedAt || '')
    };
  } else if (type === 'FAQ' && data && Array.isArray(data.items)) {
    schemaToRender = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: (data.items as { q: string; a: string }[]).map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a
        }
      }))
    };
  } else if (type === 'Service' && data) {
    schemaToRender = {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: String(data.title || ''),
      description: String(data.shortDescription || ''),
      provider: organizationSchema,
      serviceType: String(data.category || ''),
      areaServed: 'Worldwide'
    };
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaToRender) }}
    />
  );
};
