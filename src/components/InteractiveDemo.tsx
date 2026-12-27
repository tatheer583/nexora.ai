import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
} from 'lucide-react';

const HOW_IT_WORKS_STEPS = [
  {
    num: '01',
    icon: Download,
    title: 'Install',
    detail: 'Download the Windows installer, Linux package, or CLI archive and check its SHA-256 hash against SHA256SUMS.txt.',
  },
  {
    num: '02',
    icon: SlidersHorizontal,
    title: 'Configure your workspace',
    detail: 'Set up your local profile in SQLite. Use the built-in offline engine immediately or opt in to loopback Local Ollama.',
  },
  {
    num: '03',
    icon: Workflow,
    title: 'Run and review a workflow',
    detail: 'Trigger tasks manually across scoped AI roles and review every draft at the owner approval gate before exporting.',
  },
];

export const HowItWorksSection: React.FC = () => {
  return (
    <section id="how-it-works" className="py-14 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <span id="quickstart" className="sr-only" aria-hidden="true" />
      <div className="max-w-xl mb-8">
        <p className="text-xs font-mono uppercase tracking-wider text-indigo-400">How it works</p>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mt-1 text-white">
          Three straightforward steps
        </h2>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {HOW_IT_WORKS_STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <div key={step.num} className="p-5 sm:p-6 rounded-2xl studio-card flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-zinc-100">
                  <Icon className="w-4 h-4" />
                </span>
                <span className="text-xs font-mono text-zinc-500">{step.num}</span>
              </div>
              <h3 className="text-base font-semibold text-white">{step.title}</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">{step.detail}</p>
            </div>
          );
        })}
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
    title: 'Set the goal',
    detail: 'You enter an objective in your local Nexora workspace.',
    output: 'Objective: Prepare website & booking proposal for an international hospitality lead.',
  },
  {
    id: 1,
    role: 'Manager',
    title: 'Plan & assign roles',
    detail: 'Nexora breaks the goal into steps with clear permission and budget boundaries.',
    output: 'Route: Researcher → Developer → QA → Owner Approval Gate (Zero Auto-Send).',
  },
  {
    id: 2,
    role: 'Researcher',
    title: 'Check eligibility',
    detail: 'Separates open opportunities from prospects and filters closed notices.',
    output: '1 eligible open project · 1 separate prospect · 1 closed notice rejected · 0 emails sent.',
  },
  {
    id: 3,
    role: 'Developer',
    title: 'Draft scope & milestones',
    detail: 'Builds a milestone plan using your local workspace profile.',
    output: '3 milestones drafted · $0.00 unapproved API calls · SHA-256 checkpoint stored.',
  },
  {
    id: 4,
    role: 'QA Check',
    title: 'Verify draft integrity',
    detail: 'Checks that the draft matches the latest evidence and removes unsupported claims.',
    output: 'QC passed · Version v1 hash bound · Routed to Owner Approval Gate.',
  },
  {
    id: 5,
    role: 'Approval Gate',
    title: 'Paused for your review',
    detail: 'Execution stops automatically here. Nothing can be sent or exported until you approve v1.',
    output: 'Waiting for owner decision (Approving unlocks manual copy/export only).',
    needsApproval: true,
  },
  {
    id: 6,
    role: 'Ready',
    title: 'Approved for manual export',
    detail: 'Your decision is logged in local SQLite. Any later edit invalidates this approval.',
    output: 'Proposal v1 approved (Manual Copy/Export unlocked) · External auto-messages sent: 0.',
  },
];

export const InteractiveDemoSection: React.FC = () => {
  const [step, setStep] = useState<number>(0);
  const [approved, setApproved] = useState(false);

  const current = DEMO_STAGES[step];
  const progressPct = Math.round(((step + (approved ? 1 : 0)) / DEMO_STAGES.length) * 100);

  const handleNext = () => {
    if (step === 5 && !approved) return;
    if (step < DEMO_STAGES.length - 1) setStep((s) => s + 1);
  };

  const handleApprove = () => {
    setApproved(true);
    setStep(6);
  };

  const handleReset = () => {
    setApproved(false);
    setStep(0);
  };

  return (
    <section id="demo" className="py-14 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-7">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-indigo-400">Interactive Walkthrough</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mt-1 text-white">
            See how the approval gate works
          </h2>
          <p className="text-zinc-400 mt-1.5 text-sm max-w-xl">
            Step through a sample workflow to see how Nexora pauses before anything leaves your computer.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-mono">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Browser Simulation · Sample Data
        </span>
      </div>

      <div className="rounded-2xl p-5 sm:p-6 studio-card space-y-5">
        {/* Clean Step Rail */}
        <div>
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 mb-2">
            <span>Stage {step + 1} of {DEMO_STAGES.length}</span>
            <span>{approved ? 'Approved (Manual export only)' : current.needsApproval ? 'Paused at approval gate' : `${progressPct}%`}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {DEMO_STAGES.map((st) => {
              const done = st.id < step || (st.id === 6 && approved);
              const active = st.id === step;
              const isGate = st.needsApproval && active && !approved;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={st.id === 6 && !approved}
                  onClick={() => {
                    if (st.id <= 5 || approved) setStep(st.id);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-left transition ${
                    isGate
                      ? 'bg-amber-500/15 text-amber-200 border-amber-400/50 cursor-pointer'
                      : active
                        ? 'bg-white text-black border-white font-semibold cursor-pointer'
                        : done
                          ? 'bg-[#14161e] text-emerald-300 border-emerald-500/35 cursor-pointer'
                          : 'bg-[#090a0d] text-zinc-400 border-white/[0.07] hover:border-white/20 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer'
                  }`}
                >
                  <div className="text-[10px] font-mono opacity-75">0{st.id + 1}</div>
                  <div className="text-xs font-medium truncate mt-0.5">{st.role}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Stage Card */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="min-w-0 md:col-span-7 p-4 sm:p-5 rounded-xl bg-[#08090c] border border-white/[0.08] flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-indigo-400">{current.role}</div>
              <h3 className="text-lg font-semibold text-white mt-0.5">{current.title}</h3>
              <p className="text-sm text-zinc-300 mt-1.5 leading-relaxed">{current.detail}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {current.needsApproval && !approved ? (
                <button
                  type="button"
                  onClick={handleApprove}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-black hover:bg-zinc-200 transition cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Approve Proposal v1 (Manual Export)
                </button>
              ) : step < DEMO_STAGES.length - 1 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-black hover:bg-zinc-200 transition cursor-pointer"
                >
                  {step === 0 ? <Play className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  {step === 0 ? 'Start simulation' : 'Next step'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm font-medium text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Complete — Zero Unapproved Actions
                </span>
              )}

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-mono border border-white/[0.12] bg-[#101116] text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="md:col-span-5 p-4 sm:p-5 rounded-xl bg-[#08090c] border border-white/[0.08] flex flex-col justify-between gap-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
              Simulated Local Audit Output
            </div>
            <div className="p-3.5 rounded-lg bg-[#0d0e13] border border-white/[0.07] font-mono text-xs text-emerald-300 leading-relaxed">
              &gt; {current.output}
            </div>
            <div className="text-[11px] text-zinc-500">
              Runs strictly in your browser with sample data. No network requests or external actions occur.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
