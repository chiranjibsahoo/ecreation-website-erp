import React from 'react';
import { Metadata } from 'next';
import Link from 'next/link';
import { Terminal } from 'lucide-react';
import { SERVICES_DATA } from '@/lib/data/seedData';
import { Button } from '@/components/ui/button';
import { SchemaMarkup } from '@/components/seo/SchemaMarkup';
import ServicesClient from './ServicesClient';

export const metadata: Metadata = {
  title: 'Full-Spectrum IT & Software Services | Ecreation IT Solution',
  description:
    'Explore all 14 enterprise IT services delivered by Ecreation IT Solution: Custom Software, ERP & CRM, Mobile Apps, E-Commerce, AI Automation, Cloud DevOps, Cybersecurity VAPT, SEO & Marketing, BI Analytics, SaaS MVPs, API Integration, QA & 24/7 AMC Support.',
  alternates: { canonical: '/services' },
  openGraph: {
    title: 'Full-Spectrum IT & Software Services | Ecreation IT Solution',
    description:
      'Custom software, enterprise ERP & CRM, Next.js websites, mobile apps, AI automation, and digital growth services.',
    url: '/services'
  }
};

export default function ServicesPage() {
  return (
    <div className="pt-32 sm:pt-36 pb-20 sm:pb-24 bg-[#FAF8F5] dark:bg-stone-950">
      <SchemaMarkup
        type="Breadcrumb"
        data={{
          items: [
            { name: 'Home', path: '/' },
            { name: 'Services', path: '/services' }
          ]
        }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-14">
        {/* Header */}
        <div className="max-w-3xl space-y-4">
          <span className="text-xs font-bold uppercase tracking-widest text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-3 py-1 rounded-full border border-amber-200/80">
            14 End-to-End IT Practices
          </span>
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-stone-950 dark:text-white">
            Enterprise Digital &amp; IT Services
          </h1>
          <p className="text-stone-600 dark:text-stone-400 text-base sm:text-lg leading-relaxed">
            From custom software, ERP systems, mobile apps, and e-commerce stores to AI automation, cybersecurity VAPT, BI analytics, SEO growth, and 24/7 managed AMC support—everything your business needs under one roof.
          </p>
        </div>

        {/* Interactive Filterable 14-Service Catalog with Small Thumbnails */}
        <ServicesClient services={SERVICES_DATA} />

        {/* Bottom Callout — Blue with Border */}
        <div className="subsection-bordered-card p-6 sm:p-12 rounded-3xl bg-indigo-600 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl shadow-indigo-600/20">
          <div className="space-y-2 max-w-xl text-center md:text-left">
            <h3 className="text-xl sm:text-2xl font-bold text-white">Have unique architecture requirements?</h3>
            <p className="text-sm text-indigo-100">
              Our principal engineers regularly handle custom protocols, legacy migrations, and proprietary integrations.
            </p>
          </div>
          <Link href="/contact#enquiry">
            <Button size="lg" className="bg-white text-indigo-700 hover:bg-neutral-100 font-bold rounded-xl px-6 shadow-md transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer">
              <Terminal className="w-4 h-4 mr-2" />
              Discuss Custom Architecture
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
