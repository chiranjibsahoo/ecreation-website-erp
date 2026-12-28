'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Bot, Cloud, Cpu, Database, Sparkles, Workflow } from 'lucide-react';

interface PipelineStage {
  id: string;
  label: string;
  metric: string;
  icon: React.ComponentType<{ className?: string }>;
}

const AI_STAGES: PipelineStage[] = [
  { id: 'ingest', label: 'AI Lead & Voice Triage', metric: '0.3s Neural Parse', icon: Bot },
  { id: 'workflow', label: 'Smart Workflow Engine', metric: 'Zero Manual Entry', icon: Workflow },
  { id: 'erp', label: 'ERP & GST Ledger Sync', metric: 'Automated Billing', icon: Database },
  { id: 'cloud', label: 'Cloud Edge Deploy', metric: '99.98% Uptime SLA', icon: Cloud }
];

/**
 * Slim, low-height IT & AI Automation showcase ribbon for the main homepage.
 * Uses GPU-composited packet animations & interactive pipeline stages without vertical bloat.
 */
export const AiAutomationSlimBanner: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % AI_STAGES.length);
    }, 2600);
    return () => clearInterval(timer);
  }, []);

  const activeStage = AI_STAGES[activeIdx];

  return (
    <section
      aria-label="IT Engineering and AI Automation Strip"
      className="relative overflow-hidden border-y border-amber-500/40 bg-gradient-to-r from-[#071614] via-[#0B1E1A] to-[#111715] text-white"
    >
      {/* Subtle IT micro-grid backdrop + soft diagonal light sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(rgba(16, 185, 129, 0.45) 1px, transparent 1px)',
          backgroundSize: '18px 18px'
        }}
      />
      <div
        aria-hidden="true"
        className="ai-scan-beam pointer-events-none absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-amber-400/15 to-transparent"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left: Compact AI + IT Label & 1-Line Pitch */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-xs">
              <Cpu className="h-4 w-4 animate-pulse" />
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-80" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-400" />
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300 border border-amber-400/30">
                  <Sparkles className="h-2.5 w-2.5" />
                  IT &amp; AI Automation Live
                </span>
                <span className="text-[11px] font-mono text-emerald-300 truncate">
                  {activeStage.label} • <strong className="text-amber-300">{activeStage.metric}</strong>
                </span>
              </div>
              <p className="truncate text-xs sm:text-sm font-bold text-stone-100 mt-0.5">
                Autonomous AI Agents, Custom ERP Pipelines &amp; Real-Time Cloud Automation
              </p>
            </div>
          </div>

          {/* Center-Right: Compact Animated AI Node Pipeline */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2 sm:gap-2.5">
            <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto py-0.5">
              {AI_STAGES.map((stage, idx) => {
                const Icon = stage.icon;
                const isActive = idx === activeIdx;
                return (
                  <React.Fragment key={stage.id}>
                    <button
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-300 cursor-pointer ${
                        isActive
                          ? 'border-amber-400/70 bg-emerald-500/25 text-white shadow-[0_0_16px_rgba(245,158,11,0.28)] scale-[1.03]'
                          : 'border-white/10 bg-white/5 text-stone-300 hover:border-emerald-400/40 hover:text-white'
                      }`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-amber-300' : 'text-emerald-400'}`} />
                      <span className="hidden xl:inline">{stage.label.split(' ')[0]} {stage.label.split(' ')[1]}</span>
                      <span className="xl:hidden">{stage.label.split(' ')[0]}</span>
                    </button>

                    {idx < AI_STAGES.length - 1 && (
                      <div className="relative h-0.5 w-4 sm:w-6 shrink-0 overflow-hidden rounded-full bg-white/15">
                        <span className="ai-packet-dot absolute top-0 left-0 h-full w-2.5 rounded-full bg-gradient-to-r from-emerald-400 to-amber-300" />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <Link
              href="/services/ai-automation-workflows"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-stone-950 shadow-sm transition hover:bg-amber-300"
            >
              <span>Explore AI</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};
