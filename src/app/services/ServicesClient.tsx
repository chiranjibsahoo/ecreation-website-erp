'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, CheckCircle2, ChevronDown, Search, Sparkles } from 'lucide-react';
import { Service } from '@/types';
import { CardHover } from '@/components/animations/CardHover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CATEGORY_TABS: { id: string; label: string }[] = [
  { id: 'all', label: 'All Services' },
  { id: 'engineering', label: 'Software & Apps' },
  { id: 'enterprise', label: 'ERP & Integrations' },
  { id: 'ecommerce', label: 'E-Commerce' },
  { id: 'ai', label: 'AI & Automation' },
  { id: 'cloud', label: 'Cloud & Support' },
  { id: 'security', label: 'Cybersecurity' },
  { id: 'marketing', label: 'SEO & Growth' },
  { id: 'data', label: 'Data & BI' },
  { id: 'design', label: 'UI/UX Design' }
];

function getServiceThumbnail(slug: string, category: string): string {
  const s = `${slug} ${category}`.toLowerCase();
  if (s.includes('erp') || s.includes('crm') || s.includes('legacy') || s.includes('api')) {
    return '/images/showcase/erp-automation-showcase.jpg';
  }
  if (s.includes('mobile')) return '/images/showcase/mobile-app-showcase.jpg';
  if (s.includes('ai') || s.includes('automation')) return '/images/showcase/ai-workflow-showcase.jpg';
  if (s.includes('cloud') || s.includes('devops') || s.includes('security') || s.includes('vapt') || s.includes('support')) {
    return '/images/showcase/cloud-security-showcase.jpg';
  }
  if (s.includes('market') || s.includes('seo') || s.includes('social')) {
    return '/images/showcase/social-marketing-showcase.jpg';
  }
  if (s.includes('data') || s.includes('analytics') || s.includes('bi')) {
    return '/images/blog/microservices-cloud.jpg';
  }
  if (s.includes('ecommerce') || s.includes('retail')) {
    return '/images/blog/seo-web-growth.jpg';
  }
  if (s.includes('saas') || s.includes('mvp')) {
    return '/images/blog/erp-architecture.jpg';
  }
  return '/images/showcase/web-design-showcase.jpg';
}

export default function ServicesClient({ services }: { services: Service[] }) {
  const [activeCat, setActiveCat] = useState('all');
  const [search, setSearch] = useState('');
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [toggledCardId, setToggledCardId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      const catOk = activeCat === 'all' || svc.category === activeCat;
      if (!catOk) return false;
      if (!q) return true;
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.shortDescription.toLowerCase().includes(q) ||
        svc.fullDescription.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.techStack.some((t) => t.toLowerCase().includes(q)) ||
        svc.features.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [services, activeCat, search]);

  return (
    <div className="space-y-8">
      {/* Interactive Category Filter & Search Strip */}
      <div className="subsection-bordered-card bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 md:max-w-md">
            <Search className="w-4 h-4 text-amber-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ERP, Mobile App, E-Commerce, SEO, Cybersecurity, AI, AMC..."
              className="pl-10 h-10 rounded-2xl text-xs bg-[#FAF8F5] dark:bg-stone-800 border-amber-500/30"
            />
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-stone-600 dark:text-stone-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>
              Showing {filtered.length} of {services.length} IT Services
            </span>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {CATEGORY_TABS.map((tab) => {
            const count =
              tab.id === 'all'
                ? services.length
                : services.filter((s) => s.category === tab.id).length;
            if (tab.id !== 'all' && count === 0) return null;
            const active = activeCat === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCat(tab.id)}
                className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-stone-950 text-amber-400 shadow-sm border border-amber-500/40'
                    : 'bg-[#FAF8F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:bg-amber-50'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Services Grid with Small Preview Thumbnails */}
      {filtered.length === 0 ? (
        <div className="subsection-bordered-card bg-white dark:bg-stone-900 rounded-3xl p-10 text-center space-y-3">
          <p className="text-sm font-bold text-stone-900 dark:text-white">
            No services match &ldquo;{search}&rdquo;
          </p>
          <Button
            size="sm"
            onClick={() => {
              setSearch('');
              setActiveCat('all');
            }}
            className="rounded-xl bg-amber-500 text-stone-950 font-bold text-xs cursor-pointer"
          >
            View All {services.length} Services
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          {filtered.map((service) => {
            const isExpanded = hoveredCardId === service.id || toggledCardId === service.id;
            return (
              <div
                key={service.id}
                onMouseEnter={() => setHoveredCardId(service.id)}
                onMouseLeave={() => setHoveredCardId((prev) => (prev === service.id ? null : prev))}
                className="h-full"
              >
                <CardHover className="subsection-bordered-card h-full bg-white dark:bg-stone-900 p-6 sm:p-7 rounded-3xl flex flex-col justify-between space-y-5">
                  <div className="space-y-3.5">
                    <div className="flex items-start gap-4">
                      <Link
                        href={`/services/${service.slug}`}
                        className="group relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-2xl border border-amber-500/35 bg-stone-900 shadow-sm"
                      >
                        <Image
                          src={getServiceThumbnail(service.slug, service.category)}
                          alt={service.title}
                          fill
                          sizes="96px"
                          className="object-cover transition-transform duration-500 group-hover:scale-110"
                        />
                      </Link>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-md border border-amber-500/35">
                            {service.category}
                          </span>
                          <div className="font-mono text-[11px] text-stone-500">
                            {service.techStack.slice(0, 2).join(' · ')}
                          </div>
                        </div>

                        <h2 className="text-lg sm:text-xl font-bold text-stone-950 dark:text-white leading-snug">
                          {service.title}
                        </h2>
                      </div>
                    </div>

                    <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                      {service.fullDescription}
                    </p>

                    {/* Minimized by default; smoothly expands on mouse hover (or tap on mobile) */}
                    <div className="pt-2 border-t border-amber-500/25">
                      <button
                        type="button"
                        onClick={() =>
                          setToggledCardId((prev) => (prev === service.id ? null : service.id))
                        }
                        aria-expanded={isExpanded}
                        className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] dark:bg-stone-800/70 px-3 py-2 text-left transition hover:bg-amber-50 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        <span className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-white">
                          Core Capabilities ({service.features.length})
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          {isExpanded ? 'Hide' : 'Hover to view'}
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform duration-300 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </span>
                      </button>

                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                          isExpanded ? 'grid-rows-[1fr] opacity-100 mt-2.5' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="grid grid-cols-1 gap-2">
                            {service.features.map((feat) => (
                              <div
                                key={feat}
                                className="subsection-bordered-item flex items-start gap-2.5 text-xs text-stone-700 dark:text-stone-300 p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-stone-800/60"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-3">
                    <Link href={`/services/${service.slug}`}>
                      <Button variant="outline" size="sm" className="subsection-bordered-item rounded-xl text-xs cursor-pointer">
                        View Specifications
                        <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                      </Button>
                    </Link>
                    <Link href={`/contact?service=${encodeURIComponent(service.title)}`}>
                      <Button
                        size="sm"
                        className="bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-stone-950 font-black border border-amber-600/40 shadow-md shadow-amber-500/30 ring-2 ring-amber-400/40 rounded-xl px-4 text-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-amber-500/40 cursor-pointer"
                      >
                        Enquire Now
                        <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                      </Button>
                    </Link>
                  </div>
                </CardHover>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
