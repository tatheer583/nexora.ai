import React from 'react';
import {
  Activity,
  Bot,
  ChevronDown,
  HardDrive,
  ShieldCheck,
  Terminal,
  Workflow,
} from 'lucide-react';
import { PRODUCT_FEATURES, PRODUCT_PILLARS, type ProductPillar } from '../data/siteData';

const PILLAR_ICONS: Record<ProductPillar['id'], React.ComponentType<{ className?: string }>> = {
  workflows: Workflow,
  agents: Bot,
  approvals: ShieldCheck,
  local: HardDrive,
  tokens: Activity,
  devtools: Terminal,
};

const WORKFLOW_CHAIN = ['Owner', 'Manager', 'Specialists', 'Checks', 'Approval Gate'] as const;

export const FeaturesSection: React.FC = () => {
  return (
    <section id="features" className="py-14 sm:py-18 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="section-kicker">01 / Overview</p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
            Built for local control
          </h2>
        </div>

        {/* Minimal 1-line execution chain */}
        <ol aria-label="Execution chain" className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-400">
          {WORKFLOW_CHAIN.map((step, i) => (
            <li key={step} className="inline-flex items-center gap-1.5">
              <span
                className={`px-2 py-1 rounded border ${
                  i === WORKFLOW_CHAIN.length - 1
                    ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                    : 'bg-[#0e0e12] border-white/[0.08] text-zinc-300'
                }`}
              >
                {step}
              </span>
              {i < WORKFLOW_CHAIN.length - 1 && <span aria-hidden="true" className="text-zinc-600">→</span>}
            </li>
          ))}
        </ol>
      </div>

      {/* Crisp T3-style 6-cell hairline monochrome grid */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.08] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px">
        {PRODUCT_PILLARS.map((pillar) => {
          const Icon = PILLAR_ICONS[pillar.id];
          const badgeClass =
            pillar.badgeTone === 'ready'
              ? 'text-emerald-300'
              : pillar.badgeTone === 'local'
                ? 'text-zinc-400'
                : 'text-amber-300';

          return (
            <article
              key={pillar.id}
              className="min-w-0 bg-[#0b0b0f] hover:bg-[#101015] transition-colors p-5 sm:p-6 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <Icon className="w-4 h-4 text-zinc-300" />
                <span className={`font-mono text-[10.5px] ${badgeClass}`}>{pillar.badge}</span>
              </div>
              <div>
                <h3 className="text-[15.5px] font-semibold tracking-[-0.015em] text-white">{pillar.title}</h3>
                <p className="text-[13px] text-zinc-400 mt-1 leading-relaxed">{pillar.summary}</p>
              </div>
            </article>
          );
        })}
      </div>

      {/* Collapsed full scope matrix — zero clutter until opened */}
      <details className="mt-4 rounded-xl studio-surface p-3.5 group">
        <summary className="flex items-center justify-between gap-3 cursor-pointer text-xs font-medium text-zinc-300 hover:text-white select-none">
          <span>Full preview scope ({PRODUCT_FEATURES.length} modules)</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180 shrink-0" />
        </summary>
        <div className="mt-3.5 pt-3.5 border-t border-white/[0.08] grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PRODUCT_FEATURES.map((feat) => {
            const isReady = feat.status === 'Implemented';
            const isHeld = feat.status === 'On HOLD (Community Source)';
            return (
              <div key={feat.title} className="p-3 rounded-lg bg-[#08080a] border border-white/[0.07] space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-medium text-zinc-100">{feat.title}</div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                      isReady
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                        : isHeld
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                          : 'bg-white/[0.04] text-zinc-300 border-white/[0.12]'
                    }`}
                  >
                    {isReady ? 'Ready' : isHeld ? 'HOLD' : 'Optional'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{feat.description}</p>
              </div>
            );
          })}
        </div>
      </details>
    </section>
  );
};
