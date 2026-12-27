import React, { useState } from 'react';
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

export const FeaturesSection: React.FC = () => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section id="features" className="py-14 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-8">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-indigo-400">Product</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mt-1 text-white">
            Built for clarity, control, and local privacy
          </h2>
        </div>
        <p className="text-sm text-zinc-400 max-w-md">
          Everything needed to coordinate agents locally — with honest preview status and zero hidden cloud calls.
        </p>
      </div>

      {/* 6 Compact Visual Capability Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {PRODUCT_PILLARS.map((pillar) => {
          const Icon = PILLAR_ICONS[pillar.id];
          const isOpen = expandedId === pillar.id;
          const badgeClass =
            pillar.badgeTone === 'ready'
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
              : pillar.badgeTone === 'local'
                ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/25'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25';

          return (
            <article
              key={pillar.id}
              className="p-5 rounded-2xl studio-card studio-card-interactive flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="p-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-zinc-100">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono border ${badgeClass}`}>
                    {pillar.badge}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white">{pillar.title}</h3>
                <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">{pillar.summary}</p>
              </div>

              <div className="pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedId(isOpen ? null : pillar.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                >
                  <span>{isOpen ? 'Show less' : 'Learn more'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                  <div className="mt-3 space-y-2 text-xs text-zinc-400 leading-relaxed">
                    {pillar.details.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                    <div className="pt-1 flex flex-wrap gap-3">
                      {pillar.actionHref && pillar.actionLabel && (
                        <a href={pillar.actionHref} className="text-indigo-300 hover:text-indigo-200 font-medium">
                          {pillar.actionLabel} →
                        </a>
                      )}
                      <a href="#docs" className="text-zinc-300 hover:text-white underline underline-offset-2">
                        Read docs
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Expandable Full Capability & Preview Status Matrix (Zero Info Lost) */}
      <details className="mt-5 rounded-xl studio-surface p-4 group">
        <summary className="flex items-center justify-between gap-3 cursor-pointer text-xs font-medium text-zinc-300 hover:text-white select-none">
          <span>View full capability &amp; preview status list ({PRODUCT_FEATURES.length} items)</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180 shrink-0" />
        </summary>
        <div className="mt-4 pt-4 border-t border-white/[0.08] grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PRODUCT_FEATURES.map((feat) => {
            const isReady = feat.status === 'Implemented';
            const isHeld = feat.status === 'On HOLD (Community Source)';
            return (
              <div key={feat.title} className="p-3.5 rounded-xl bg-[#08090c] border border-white/[0.07] space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-100">{feat.title}</div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                      isReady
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                        : isHeld
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                          : 'bg-white/[0.05] text-zinc-300 border-white/[0.12]'
                    }`}
                  >
                    {feat.status}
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
