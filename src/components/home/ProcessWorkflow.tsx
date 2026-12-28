'use client';

import React from 'react';
import { Compass, Code, ShieldCheck, Rocket } from 'lucide-react';
import { motion } from 'motion/react';
import { FadeIn } from '@/components/animations/FadeIn';
import { CardHover } from '@/components/animations/CardHover';

export const ProcessWorkflow = () => {
  const steps = [
    {
      number: '01',
      title: 'Discovery & System Architecture',
      description: 'We analyze your business workflows, define database schemas, establish security boundaries, and deliver an interactive prototype before writing production code.',
      icon: Compass,
      tags: ['Domain Analysis', 'Schema Design', 'Architecture Plan']
    },
    {
      number: '02',
      title: 'Agile Engineering Sprints',
      description: 'Our senior developers write modular, type-safe Next.js and Supabase code in transparent bi-weekly sprints, providing continuous staging preview access.',
      icon: Code,
      tags: ['TypeScript', 'Supabase RLS', 'Sprint Demos']
    },
    {
      number: '03',
      title: 'Rigorous Verification & Security',
      description: 'Every interface and API undergoes automated regression tests, WCAG accessibility auditing, and vulnerability scans to guarantee enterprise durability.',
      icon: ShieldCheck,
      tags: ['OWASP Top 10', 'Performance Auditing', 'Zero-Bug Policy']
    },
    {
      number: '04',
      title: 'Global Deployment & 24/7 SLA',
      description: 'We orchestrate zero-downtime production launches with edge CDN caching, multi-region replication, continuous telemetry, and ongoing SLA maintenance.',
      icon: Rocket,
      tags: ['CI/CD Pipelines', 'Edge Routing', 'Ongoing SLA Support']
    }
  ];

  return (
    <section id="process" className="py-24 bg-slate-50/70 dark:bg-slate-950 border-t border-slate-200/60 dark:border-slate-800 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
          <FadeIn direction="pop" repeat>
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-3 py-1 rounded-full border border-amber-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Engineering Pipeline
            </span>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white mt-3">
              Predictable, Transparent Delivery
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-base sm:text-lg">
              No guesswork, no bloated meetings. A battle-tested engineering pipeline engineered for clarity, speed, and uncompromising quality.
            </p>
          </FadeIn>
        </div>

        <div className="relative">
          {/* Desktop Animated Pipeline Bus Connecting Steps 01 -> 04 */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-11 left-[12%] right-[12%] h-[2px] bg-amber-500/20 rounded-full overflow-hidden pointer-events-none"
          >
            <motion.div
              animate={{ x: ['-20%', '520%'] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
              className="w-1/5 h-full bg-gradient-to-r from-transparent via-amber-500 to-emerald-500 rounded-full"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 relative z-10">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <FadeIn key={step.number} delay={idx * 0.1} direction="pop" repeat>
                  <CardHover className="subsection-bordered-card relative bg-card rounded-2xl p-7 h-full flex flex-col justify-between overflow-hidden">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-2xl font-black font-mono text-muted-foreground/35 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-300">
                          {step.number}
                        </span>
                        <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center border border-amber-500/30 group-hover:scale-110 group-hover:rotate-6 group-hover:bg-amber-500 group-hover:text-stone-950 transition-all duration-300">
                          <Icon className="w-5 h-5" />
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors">
                        {step.title}
                      </h3>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {step.description}
                      </p>
                    </div>

                    <div className="pt-4 mt-6 border-t border-border/60 flex flex-wrap gap-1.5">
                      {step.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] font-medium px-2 py-0.5 rounded-sm bg-muted text-foreground border border-transparent group-hover:border-amber-500/30 transition-colors"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </CardHover>
                </FadeIn>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
