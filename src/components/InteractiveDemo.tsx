import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
} from 'lucide-react';

const HOW_IT_WORKS_STEPS = [
  {
    num: '01',
    icon: Download,
    title: 'Download & verify',
    detail: 'Install Desktop or CLI and verify the SHA-256 checksum.',
  },
  {
    num: '02',
    icon: SlidersHorizontal,
    title: 'Open local workspace',
    detail: 'Start offline immediately, or point to local Ollama.',
  },
  {
    num: '03',
    icon: Workflow,
    title: 'Run & approve',
    detail: 'Review every versioned draft before manual export.',
  },
];

export const HowItWorksSection: React.FC = () => {
  return (
    <section id="how-it-works" className="py-14 sm:py-18 studio-band border-b border-white/[0.08]">
      <span id="quickstart" className="sr-only" aria-hidden="true" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="mb-8">
          <p className="section-kicker">02 / How it works</p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
            Three steps to start
          </h2>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0d0d11] overflow-hidden grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
          {HOW_IT_WORKS_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="p-5 sm:p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <Icon className="w-4 h-4 text-zinc-300" />
                  <span className="font-mono text-xs text-zinc-500">{step.num}</span>
                </div>
                <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-white">{step.title}</h3>
                <p className="text-[13px] text-zinc-400 leading-relaxed">{step.detail}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

interface Stage {
  id: number;
  role: string;
  title: string;
  detail: string;
  output: string;
  needsApproval?: boolean;
}

const DEMO_STAGES: Stage[] = [
  {
    id: 0,
    role: 'Owner',
    title: 'Set a goal',
    detail: 'Enter a task inside your local workspace.',
    output: 'Goal: Prepare a scoped website & booking proposal.',
  },
  {
    id: 1,
    role: 'Manager',
    title: 'Plan the workflow',
    detail: 'Assigns scoped roles with permission and budget limits.',
    output: 'DAG: Researcher → Developer → QA → Approval Gate.',
  },
  {
    id: 2,
    role: 'Researcher',
    title: 'Filter opportunities',
    detail: 'Separates open projects from prospects and skips closed items.',
    output: '1 open project · 1 separate prospect · 0 messages sent.',
  },
  {
    id: 3,
    role: 'Developer',
    title: 'Draft milestones',
    detail: 'Builds a realistic milestone plan from your local profile.',
    output: '3 milestones drafted · $0.00 spend · Saved to SQLite.',
  },
  {
    id: 4,
    role: 'QA Check',
    title: 'Verify claims',
    detail: 'Checks scope against saved notes and locks draft v1.',
    output: 'Checks passed · Draft v1 locked for owner review.',
  },
  {
    id: 5,
    role: 'Approval Gate',
    title: 'Paused for sign-off',
    detail: 'Nothing can be copied or exported until you approve v1.',
    output: 'Awaiting owner approval (manual export only).',
    needsApproval: true,
  },
  {
    id: 6,
    role: 'Done',
    title: 'Ready to export',
    detail: 'Any later edit bumps the version and clears approval.',
    output: 'Proposal v1 approved · Automatic messages sent: 0.',
  },
];

const reviewStep = DEMO_STAGES.findIndex(stage => stage.needsApproval);
const lastStep = DEMO_STAGES.length - 1;

export const InteractiveDemoSection: React.FC = () => {
  const [step, setStep] = useState<number>(0);
  const [approved, setApproved] = useState(false);

  const current = DEMO_STAGES[step];

  const handleNext = () => {
    const limit = approved ? lastStep : reviewStep;
    setStep(currentStep => Math.min(currentStep + 1, limit));
  };

  const handleApprove = () => {
    if (!current.needsApproval) return;
    setApproved(true);
    setStep(lastStep);
  };

  const handleReset = () => {
    setApproved(false);
    setStep(0);
  };

  return (
    <section id="demo" className="py-14 sm:py-18 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-7">
        <div>
          <p className="section-kicker">03 / Simulation</p>
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.035em] mt-2 text-white">
            Try the approval gate
          </h2>
        </div>

        <span className="self-start sm:self-auto px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/[0.1] text-zinc-300 font-mono text-[11px]">
          Sample data · Browser only
        </span>
      </div>

      <div className="rounded-xl p-4 sm:p-5 studio-card space-y-4">
        <div className="space-y-2">
          <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                approved ? 'bg-emerald-400' : current.needsApproval ? 'bg-amber-400' : 'bg-zinc-100'
              }`}
              style={{ width: `${Math.round(((step + 1) / DEMO_STAGES.length) * 100)}%` }}
            />
          </div>

          <div role="group" aria-label="Simulation steps" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {DEMO_STAGES.map((st) => {
              const done = approved || st.id < step;
              const active = st.id === step;
              const isGate = st.needsApproval && active && !approved;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  disabled={st.id > reviewStep && !approved}
                  onClick={() => {
                    if (st.id <= reviewStep || approved) setStep(st.id);
                  }}
                  className={`px-2.5 py-2 rounded-lg border text-left transition ${
                    isGate
                      ? 'bg-amber-500/15 text-amber-200 border-amber-400/50 cursor-pointer'
                      : active
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold cursor-pointer'
                        : done
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25 cursor-pointer'
                          : 'bg-[#08080a] text-zinc-400 border-white/[0.07] hover:border-white/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer'
                  }`}
                >
                  <div className="text-[10px] font-mono opacity-75">Step {st.id + 1}</div>
                  <div className="text-xs font-medium truncate mt-0.5">{st.role}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="min-w-0 md:col-span-7 p-4 sm:p-5 rounded-lg bg-[#08080a] border border-white/[0.08] flex flex-col justify-between gap-4">
            <div aria-live="polite" aria-atomic="true">
              <span
                className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] mb-2 border ${
                  current.needsApproval && !approved
                    ? 'bg-amber-500/12 text-amber-300 border-amber-400/30'
                    : approved && step === lastStep
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                      : 'bg-white/[0.05] text-zinc-300 border-white/[0.12]'
                }`}
              >
                {current.role} · {step + 1}/{DEMO_STAGES.length}
              </span>
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-white">{current.title}</h3>
              <p className="text-sm text-zinc-400 mt-1">{current.detail}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {current.needsApproval && !approved ? (
                <button
                  type="button"
                  onClick={handleApprove}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-400 text-zinc-950 hover:bg-emerald-300 transition cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Approve Proposal v1
                </button>
              ) : step < lastStep ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-zinc-100 text-zinc-950 hover:bg-white transition cursor-pointer"
                >
                  {step === 0 ? <Play className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  {step === 0 ? 'Start simulation' : 'Next step'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Zero Unapproved Actions
                </span>
              )}

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/[0.12] bg-white/[0.03] text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="min-w-0 md:col-span-5 rounded-lg bg-[#08080a] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.07] bg-[#0e0e12]">
              <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="font-mono text-[11px] text-zinc-500">session.log</span>
            </div>
            <div className="p-4 flex-1 flex items-center">
              <div className="w-full p-3 rounded-lg bg-[#0d0d11] border border-white/[0.07] font-mono text-xs text-emerald-300 leading-relaxed">
                &gt; {current.needsApproval && approved ? 'Proposal v1 approved (manual export unlocked) · Automatic messages sent: 0.' : current.output}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
