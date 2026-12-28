'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useInView } from 'motion/react';
import { COMPANY_INFO } from '@/lib/data/seedData';
import { FadeIn } from '@/components/animations/FadeIn';
import { CardHover } from '@/components/animations/CardHover';

function AnimatedStatValue({ raw }: { raw: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const match = raw.match(/^([^\d.]*)([\d.]+)(.*)$/);
  const [display, setDisplay] = useState(raw);

  useEffect(() => {
    if (!inView || !match) return;
    const prefix = match[1] || '';
    const target = parseFloat(match[2]);
    const suffix = match[3] || '';
    const decimals = match[2].includes('.') ? match[2].split('.')[1].length : 0;

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(raw);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const duration = 1150;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = (target * eased).toFixed(decimals);
      setDisplay(`${prefix}${current}${suffix}`);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(raw);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [inView, raw]);

  return (
    <span ref={ref} className="tabular-nums">
      {display}
    </span>
  );
}

export const StatsSection = () => {
  return (
    <section className="py-12 bg-gradient-to-r from-[#E3F1EB] via-[#EFF4EC] to-[#F5EFE0] border-y border-amber-500/35 text-stone-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 text-center">
          {COMPANY_INFO.stats.map((stat, idx) => (
            <FadeIn key={stat.label} delay={idx * 0.08} direction="pop" repeat>
              <CardHover className="subsection-bordered-card rounded-2xl bg-white/90 p-5 sm:p-6 space-y-1.5 overflow-hidden">
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Verified Metric</span>
                </div>
                <span className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-amber-700 block group-hover:scale-105 transition-transform duration-300">
                  <AnimatedStatValue raw={stat.value} />
                </span>
                <p className="text-xs sm:text-sm text-stone-700 font-bold">
                  {stat.label}
                </p>
              </CardHover>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
};
