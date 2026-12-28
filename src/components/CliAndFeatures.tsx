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

const WORKFLOW_CHAIN = [
  { role: 'Owner', detail: 'Sets goal & limits' },
  { role: 'Manager', detail: 'Builds DAG plan' },
  { role: 'Specialists', detail: 'Scoped roles draft' },
  { role: 'Policy Guards', detail: 'Live tool checks' },
  { role: 'Approval Gate', detail: 'Version-locked review', gate: true },
] as const;

const MiniVisual: React.FC<{ id: ProductPillar['id'] }> = ({ id }) => {
  if (id === 'workflows') {
    return (
      <div className="mt-3 p-3 rounded-lg bg-[#08080a] border border-white/[0.07] flex flex-wrap items-center gap-2 text-[11px] font-mono">
        <span className="px-2 py-1 rounded bg-white/[0.05] text-zinc-200">01 Research</span>
        <ArrowRight className="w-3 h-3 text-zinc-600" />
        <span className="px-2 py-1 rounded bg-white/[0.05] text-zinc-200">02 Plan Scope</span>
        <ArrowRight className="w-3 h-3 text-zinc-600" />
        <span className="px-2 py-1 rounded bg-white/[0.05] text-zinc-200">03 QA Check</span>
        <ArrowRight className="w-3 h-3 text-zinc-600" />
        <span className="px-2 py-1 rounded bg-amber-500/12 border border-amber-400/25 text-amber-200">
          04 Approval
        </span>
      </div>
    );
  }
  if (id === 'approvals') {
    return (
      <div className="mt-3 p-3 rounded-lg bg-[#08080a] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-zinc-200 font-mono text-[11.5px]">proposal@v1 · awaiting owner</span>
        </div>
        <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-mono text-[10.5px]">
          0 auto-sent
        </span>
      </div>
    );
  }
  if (id === 'agents') {
    return (
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-mono">
        {['Manager', 'Researcher', 'Writer', 'QA', '+9 inactive'].map((role) => (
          <span key={role} className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-zinc-300">
            {role}
          </span>
        ))}
      </div>
    );
  }
  if (id === 'local') {
    return (
      <div className="mt-3 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.07] flex items-center justify-between text-[11px] font-mono text-zinc-400">
        <span>WAL SQLite + OS Keychain</span>
        <span className="text-emerald-400">local</span>
      </div>
    );
  }
  if (id === 'tokens') {
    return (
      <div className="mt-3 space-y-1.5 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.07]">
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
          <span>Runs · Budgets · Colab mins</span>
          <span className="text-zinc-200">isolated</span>
        </div>
        <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden flex gap-0.5">
          <span className="w-1/2 bg-zinc-200 rounded-l-full" />
          <span className="w-1/4 bg-zinc-500" />
          <span className="w-1/6 bg-emerald-400 rounded-r-full" />
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 p-2.5 rounded-lg bg-[#08080a] border border-white/[0.07] font-mono text-[11px] text-zinc-200 flex items-center justify-between gap-2">
      <span>$ nexora run --demo</span>
      <span className="text-amber-300 text-[10px]">external: HOLD</span>
    </div>
  );
};

export const FeaturesSection: React.FC = () => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section id="features" className="py-16 sm:py-20 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
        <div className="max-w-2xl">
          <p className="section-kicker">01 / Overview</p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
            Local control over every role and draft
          </h2>
          <p className="text-zinc-400 mt-2.5 text-sm sm:text-base leading-relaxed">
            Built for transparent daily work — enable only the roles you want, inspect every output before sharing, and keep workspace records on your own machine.
          </p>
        </div>
      </div>

      {/* Crisp Monochrome Architecture Strip */}
      <div className="mb-6 rounded-xl studio-surface p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
            Workspace execution chain
          </span>
          <span className="font-mono text-[11px] text-zinc-500">
            Manual trigger · Zero auto-send
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {WORKFLOW_CHAIN.map((node, i) => (
            <div
              key={node.role}
              className={`px-3 py-2.5 rounded-lg border flex flex-col justify-between gap-1 ${
                'gate' in node && node.gate
                  ? 'bg-amber-500/[0.07] border-amber-400/30'
                  : 'bg-[#08080a] border-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between text-[10.5px] font-mono text-zinc-500">
                <span>0{i + 1}</span>
                {'gate' in node && node.gate && <span className="text-amber-300">GATE</span>}
              </div>
              <div className="text-xs font-semibold text-zinc-100">{node.role}</div>
              <div className="text-[11px] text-zinc-400">{node.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Clean Monochrome Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3.5">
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
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
              : pillar.badgeTone === 'local'
                ? 'bg-white/[0.05] text-zinc-300 border-white/[0.12]'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25';

          return (
            <article
              key={pillar.id}
              className={`min-w-0 ${spanClass} p-5 rounded-xl studio-card studio-card-interactive flex flex-col justify-between gap-4`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.1] text-zinc-200">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className={`px-2 py-0.5 rounded font-mono text-[10.5px] border ${badgeClass}`}>
                    {pillar.badge}
                  </span>
                </div>
                <h3 className="text-[16.5px] font-semibold tracking-[-0.015em] text-white">{pillar.title}</h3>
                <p className="text-sm text-zinc-400 mt-1 leading-relaxed">{pillar.summary}</p>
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
                    <a href={pillar.actionHref} className="text-xs font-medium text-zinc-200 hover:text-white underline underline-offset-4 decoration-white/25 hover:decoration-white">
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
      <details className="mt-4 rounded-xl studio-surface p-4 group">
        <summary className="flex items-center justify-between gap-3 cursor-pointer text-xs sm:text-sm font-medium text-zinc-200 hover:text-white select-none">
          <span>See all {PRODUCT_FEATURES.length} modules &amp; honest preview status</span>
          <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open:rotate-180 shrink-0" />
        </summary>
        <div className="mt-4 pt-4 border-t border-white/[0.08] grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PRODUCT_FEATURES.map((feat) => {
            const isReady = feat.status === 'Implemented';
            const isHeld = feat.status === 'On HOLD (Community Source)';
            return (
              <div key={feat.title} className="p-3.5 rounded-lg bg-[#08080a] border border-white/[0.07] space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-100">{feat.title}</div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                      isReady
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                        : isHeld
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                          : 'bg-white/[0.04] text-zinc-300 border-white/[0.12]'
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
