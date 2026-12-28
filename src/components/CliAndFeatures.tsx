import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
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

const PILLAR_ICON_STYLES: Record<ProductPillar['id'], string> = {
  workflows: 'bg-indigo-500/15 border-indigo-400/25 text-indigo-300',
  agents: 'bg-sky-500/15 border-sky-400/25 text-sky-300',
  approvals: 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300',
  local: 'bg-violet-500/15 border-violet-400/25 text-violet-300',
  tokens: 'bg-cyan-500/15 border-cyan-400/25 text-cyan-300',
  devtools: 'bg-amber-500/15 border-amber-400/25 text-amber-300',
};

const MiniVisual: React.FC<{ id: ProductPillar['id'] }> = ({ id }) => {
  if (id === 'workflows') {
    return (
      <div className="mt-3 p-3 rounded-xl bg-[#090a0f] border border-white/[0.07] flex flex-wrap items-center gap-2 text-[11px]">
        <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-zinc-200 font-medium">1. Research</span>
        <ArrowRight className="w-3.5 h-3.5 text-zinc-600" />
        <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-zinc-200 font-medium">2. Plan Scope</span>
        <ArrowRight className="w-3.5 h-3.5 text-zinc-600" />
        <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-zinc-200 font-medium">3. QA Check</span>
        <ArrowRight className="w-3.5 h-3.5 text-zinc-600" />
        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 font-medium">
          4. Your Approval
        </span>
      </div>
    );
  }
  if (id === 'approvals') {
    return (
      <div className="mt-3 p-3 rounded-xl bg-[#090a0f] border border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-zinc-200 font-medium">Proposal v1 · Ready for review</span>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
          0 sent automatically
        </span>
      </div>
    );
  }
  if (id === 'agents') {
    return (
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
        {['Manager', 'Researcher', 'Writer', 'QA', '+9 templates'].map((role) => (
          <span key={role} className="px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-zinc-300">
            {role}
          </span>
        ))}
      </div>
    );
  }
  if (id === 'local') {
    return (
      <div className="mt-3 p-2.5 rounded-xl bg-[#090a0f] border border-white/[0.07] flex items-center justify-between text-[11px] text-zinc-400">
        <span>Local SQLite + OS Keychain</span>
        <span className="text-emerald-400 font-medium">On device</span>
      </div>
    );
  }
  if (id === 'tokens') {
    return (
      <div className="mt-3 space-y-1.5 p-2.5 rounded-xl bg-[#090a0f] border border-white/[0.07]">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>Local runs · Budgets · Colab mins</span>
          <span className="text-cyan-300 font-medium">Separated</span>
        </div>
        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden flex gap-0.5">
          <span className="w-1/2 bg-indigo-400 rounded-l-full" />
          <span className="w-1/4 bg-cyan-400" />
          <span className="w-1/6 bg-emerald-400 rounded-r-full" />
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 p-2.5 rounded-xl bg-[#090a0f] border border-white/[0.07] font-mono text-[11px] text-sky-200 flex items-center justify-between gap-2">
      <span>$ nexora run --demo</span>
      <span className="text-amber-300 font-sans text-[10px]">External APIs: HOLD</span>
    </div>
  );
};

export const FeaturesSection: React.FC = () => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section id="features" className="py-16 sm:py-20 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">What Nexora does</p>
        <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] mt-1 text-white">
          AI teamwork you can actually see and trust
        </h2>
        <p className="text-zinc-400 mt-2 text-sm sm:text-base">
          Designed for everyday clarity — turn on only the helpers you want, review every draft before it goes out, and keep your files private.
        </p>
      </div>

      {/* Asymmetric Bento Grid (4+2, 2+4, 3+3) — Engaging Visual Rhythm */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
        {(['workflows', 'agents', 'local', 'approvals', 'tokens', 'devtools'] as const).map((pillarId) => {
          const pillar = PRODUCT_PILLARS.find((p) => p.id === pillarId)!;
          const Icon = PILLAR_ICONS[pillar.id];
          const isOpen = expandedId === pillar.id;
          const spanMap: Record<ProductPillar['id'], string> = {
            workflows: 'lg:col-span-4',
            agents: 'lg:col-span-2',
            local: 'lg:col-span-2',
            approvals: 'lg:col-span-4',
            tokens: 'lg:col-span-3',
            devtools: 'lg:col-span-3',
          };
          const spanClass = spanMap[pillar.id];
          const badgeClass =
            pillar.badgeTone === 'ready'
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
              : pillar.badgeTone === 'local'
                ? 'bg-violet-500/10 text-violet-300 border-violet-500/25'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25';

          return (
            <article
              key={pillar.id}
              className={`min-w-0 ${spanClass} p-5 sm:p-6 rounded-2xl studio-card studio-card-interactive flex flex-col justify-between gap-4`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`p-2 rounded-xl border ${PILLAR_ICON_STYLES[pillar.id]}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badgeClass}`}>
                    {pillar.badge}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-white">{pillar.title}</h3>
                <p className="text-sm text-zinc-300 mt-1 leading-relaxed">{pillar.summary}</p>
                <MiniVisual id={pillar.id} />
              </div>

              <div className="pt-3 border-t border-white/[0.07]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`pillar-details-${pillar.id}`}
                    onClick={() => setExpandedId(isOpen ? null : pillar.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                  >
                    <span>{isOpen ? 'Show less' : 'Learn more'}</span>
                    <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {pillar.actionHref && pillar.actionLabel && (
                    <a href={pillar.actionHref} className="text-xs font-medium text-indigo-300 hover:text-indigo-200">
                      {pillar.actionLabel} →
                    </a>
                  )}
                </div>

                {isOpen && (
                  <div id={`pillar-details-${pillar.id}`} className="mt-3 space-y-2 text-xs text-zinc-400 leading-relaxed">
                    {pillar.details.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                    <a href="#docs" className="inline-block pt-1 text-zinc-200 hover:text-white underline underline-offset-2">
                      Open full guide
                    </a>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Expandable Full 17-Item Feature & Honest Preview Status Matrix */}
      <details className="mt-5 rounded-xl studio-surface p-4 group">
        <summary className="flex items-center justify-between gap-3 cursor-pointer text-xs sm:text-sm font-medium text-zinc-200 hover:text-white select-none">
          <span>See all {PRODUCT_FEATURES.length} features &amp; honest preview status</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180 shrink-0" />
        </summary>
        <div className="mt-4 pt-4 border-t border-white/[0.08] grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PRODUCT_FEATURES.map((feat) => {
            const isReady = feat.status === 'Implemented';
            const isHeld = feat.status === 'On HOLD (Community Source)';
            return (
              <div key={feat.title} className="p-3.5 rounded-xl bg-[#090a0f] border border-white/[0.07] space-y-1.5">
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
