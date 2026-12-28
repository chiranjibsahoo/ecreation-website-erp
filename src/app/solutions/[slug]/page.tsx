import React from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Sparkles, Building2 } from 'lucide-react';
import { SEO_SOLUTIONS_DATA } from '@/lib/data/solutionsData';
import { Button } from '@/components/ui/button';
import { SchemaMarkup } from '@/components/seo/SchemaMarkup';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return SEO_SOLUTIONS_DATA.map((item) => ({
    slug: item.slug,
  }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const solution = SEO_SOLUTIONS_DATA.find((s) => s.slug === slug);
  if (!solution) return { title: 'Solution Not Found | Ecreation IT Solution' };

  return {
    title: solution.metaTitle,
    description: solution.metaDescription,
    keywords: solution.keywords,
    alternates: { canonical: `/solutions/${slug}` },
    openGraph: {
      title: solution.metaTitle,
      description: solution.metaDescription,
      url: `/solutions/${slug}`,
      images: [solution.heroImage],
    },
  };
}

export default async function SolutionDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const solution = SEO_SOLUTIONS_DATA.find((s) => s.slug === slug);

  if (!solution) {
    notFound();
  }

  return (
    <div className="pt-32 sm:pt-36 pb-24 bg-[#FAF8F5] dark:bg-stone-950">
      <SchemaMarkup
        type="Service"
        data={{
          title: solution.title,
          shortDescription: solution.metaDescription,
          category: 'enterprise-software',
        }}
      />
      <SchemaMarkup type="FAQ" data={{ items: solution.faqs }} />
      <SchemaMarkup
        type="Breadcrumb"
        data={{
          items: [
            { name: 'Home', path: '/' },
            { name: 'Services', path: '/services' },
            { name: solution.title, path: `/solutions/${slug}` },
          ],
        }}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <Link
          href="/services"
          className="subsection-bordered-item inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-300"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-amber-600" />
          Explore All IT Services
        </Link>

        {/* Hero Summary Card */}
        <div className="subsection-bordered-card bg-white dark:bg-stone-900 rounded-3xl overflow-hidden shadow-lg">
          <div className="relative h-56 sm:h-72 w-full bg-stone-950 border-b border-amber-500/30">
            <Image
              src={solution.heroImage}
              alt={solution.headline}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 960px"
              className="object-cover object-center opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/45 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 space-y-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300 bg-stone-950/85 px-3 py-1 rounded-full border border-amber-500/40">
                <Sparkles className="w-3.5 h-3.5" />
                {solution.locationBadge}
              </span>
              <h1 className="text-2xl sm:text-4xl font-black text-white leading-tight">
                {solution.headline}
              </h1>
            </div>
          </div>

          <div className="p-6 sm:p-10 space-y-8">
            <p className="text-base sm:text-lg text-stone-700 dark:text-stone-300 leading-relaxed font-medium">
              {solution.subheadline}
            </p>

            {/* KPI Highlights */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {solution.highlights.map((h) => (
                <div
                  key={h.label}
                  className="subsection-bordered-item p-4 rounded-2xl bg-[#FAF8F5] dark:bg-stone-800/70 text-center"
                >
                  <div className="text-lg sm:text-xl font-black text-amber-700 dark:text-amber-400">
                    {h.value}
                  </div>
                  <div className="text-xs font-semibold text-stone-600 dark:text-stone-400 mt-0.5">
                    {h.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Key Capabilities */}
            <div className="space-y-4">
              <h2 className="text-xl sm:text-2xl font-black text-stone-950 dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-600" />
                Included Engineering Modules
              </h2>
              <ul className="grid grid-cols-1 gap-3">
                {solution.modules.map((mod) => (
                  <li
                    key={mod}
                    className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-stone-800/50 border border-amber-500/20 text-sm font-medium text-stone-800 dark:text-stone-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{mod}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Related Production Case Study Link */}
            <div className="p-5 rounded-2xl bg-gradient-to-r from-[#E3F1EB] via-[#EFF4EC] to-[#F5EFE0] border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-800 block">
                  Live Production Reference
                </span>
                <p className="text-sm sm:text-base font-black text-stone-950">
                  {solution.relatedProjectTitle}
                </p>
              </div>
              <Link href={`/projects/${solution.relatedProjectSlug}`}>
                <Button
                  variant="outline"
                  className="rounded-xl font-bold border-amber-500/50 bg-white hover:bg-amber-50 text-stone-950 text-xs sm:text-sm cursor-pointer"
                >
                  View Case Study
                  <ArrowRight className="w-4 h-4 ml-1.5 text-amber-700" />
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {/* Solution FAQs */}
        <div className="subsection-bordered-card bg-white dark:bg-stone-900 rounded-3xl p-6 sm:p-10 space-y-5">
          <h2 className="text-xl sm:text-2xl font-black text-stone-950 dark:text-white">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {solution.faqs.map((faq) => (
              <div
                key={faq.q}
                className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-1.5"
              >
                <h3 className="text-sm sm:text-base font-bold text-stone-950 dark:text-white">
                  {faq.q}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="subsection-bordered-card p-6 sm:p-10 rounded-3xl bg-stone-950 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-1.5 text-center md:text-left">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-400 font-bold uppercase">
              <ShieldCheck className="w-4 h-4" />
              100% IP Ownership · Free Live Demo
            </div>
            <h2 className="text-xl sm:text-2xl font-black">
              Ready to Launch With Flat 25% OFF?
            </h2>
            <p className="text-xs sm:text-sm text-stone-300">
              Share your requirements and receive a clear cost &amp; sprint roadmap within 4 hours.
            </p>
          </div>
          <Link href="/contact#enquiry">
            <Button
              size="lg"
              className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-black rounded-xl px-6 cursor-pointer"
            >
              Book Free Consultation
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
