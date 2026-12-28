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
    num: '1',
    icon: Download,
    title: 'Install',
    detail: 'Download Nexora for Windows, Linux, or your terminal and verify the SHA-256 checksum.',
    color: 'bg-indigo-500/15 border-indigo-400/25 text-indigo-300',
  },
  {
    num: '2',
    icon: SlidersHorizontal,
    title: 'Configure your workspace',
    detail: 'Create your private local profile — start offline right away or optionally connect local Ollama.',
    color: 'bg-sky-500/15 border-sky-400/25 text-sky-300',
  },
  {
    num: '3',
    icon: Workflow,
    title: 'Run and review a workflow',
    detail: 'Let your chosen AI roles draft the work, then review and approve before copying or exporting.',
    color: 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300',
  },
];

export const HowItWorksSection: React.FC = () => {
  return (
    <section id="how-it-works" className="py-16 sm:py-20 studio-band border-b border-white/[0.08]">
      <span id="quickstart" className="sr-only" aria-hidden="true" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">How it works</p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] mt-1 text-white">
            Up and running in three clear steps
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {HOW_IT_WORKS_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="p-6 rounded-2xl studio-card flex flex-col gap-3.5">
                <div className="flex items-center justify-between">
                  <span className={`p-2.5 rounded-xl border ${step.color}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="w-7 h-7 rounded-full bg-white/[0.05] border border-white/[0.1] inline-flex items-center justify-center text-xs font-semibold text-zinc-300">
                    {step.num}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-white">{step.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{step.detail}</p>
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
    role: 'You',
    title: 'Give your team a goal',
    detail: 'Type what you want to work on inside your private Nexora workspace.',
    output: 'Goal: Prepare a website & booking proposal for a hospitality client.',
  },
  {
    id: 1,
    role: 'Manager',
    title: 'Break work into clear steps',
    detail: 'The Manager assigns roles with strict permission and budget limits.',
    output: 'Plan: Researcher → Developer → Quality Check → Your Approval Gate.',
  },
  {
    id: 2,
    role: 'Researcher',
    title: 'Sort real opportunities',
    detail: 'Separates open projects from rough leads and ignores closed listings.',
    output: '1 open project ready · 1 separate prospect · 1 closed listing skipped · 0 emails sent.',
  },
  {
    id: 3,
    role: 'Developer',
    title: 'Draft the milestone plan',
    detail: 'Builds a realistic scope and timeline from your saved workspace profile.',
    output: '3 milestones drafted · $0.00 unapproved spending · Snapshot saved locally.',
  },
  {
    id: 4,
    role: 'Quality Check',
    title: 'Verify before you see it',
    detail: 'Checks every claim against your notes and locks the draft as version v1.',
    output: 'Quality check passed · Draft v1 locked · Sent to your Approval Gate.',
  },
  {
    id: 5,
    role: 'Your Approval',
    title: 'Paused until you say yes',
    detail: 'Nexora stops automatically here. Nothing can be shared or exported until you review and approve v1.',
    output: 'Waiting for you: clicking Approve unlocks manual copy/export only.',
    needsApproval: true,
  },
  {
    id: 6,
    role: 'Done',
    title: 'Ready for manual export',
    detail: 'In Desktop, editing an approved draft requires another review. This simulation leaves your workspace unchanged.',
    output: 'Proposal v1 approved (Manual export unlocked) · Automatic messages sent: 0.',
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
    <section id="demo" className="py-16 sm:py-20 max-w-6xl mx-auto px-4 sm:px-6 border-b border-white/[0.08]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Try the workflow</p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] mt-1 text-white">
            Click through how approvals protect you
          </h2>
          <p className="text-zinc-400 mt-2 text-sm sm:text-base max-w-xl">
            Step through a sample task to see how Nexora coordinates AI roles and stops at your approval gate.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-medium">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Browser Simulation · Sample Data
        </span>
      </div>

      <div className="rounded-2xl p-5 sm:p-6 studio-card space-y-5">
        {/* Visual Progress Stepper */}
        <div className="space-y-2.5">
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                approved ? 'bg-emerald-400' : current.needsApproval ? 'bg-amber-400' : 'bg-indigo-400'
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
                  className={`px-3 py-2.5 rounded-xl border text-left transition ${
                    isGate
                      ? 'bg-amber-500/15 text-amber-200 border-amber-400/50 cursor-pointer'
                      : active
                        ? 'bg-indigo-500 text-white border-indigo-400 font-semibold cursor-pointer'
                        : done
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 cursor-pointer'
                          : 'bg-[#090a0f] text-zinc-400 border-white/[0.07] hover:border-white/20 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer'
                  }`}
                >
                  <div className="text-[10px] font-mono opacity-80">Step {st.id + 1}</div>
                  <div className="text-xs font-medium truncate mt-0.5">{st.role}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Stage Panel */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="min-w-0 md:col-span-7 p-5 rounded-xl bg-[#090a0f] border border-white/[0.08] flex flex-col justify-between gap-5">
            <div aria-live="polite" aria-atomic="true">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium mb-2 ${
                  current.needsApproval && !approved
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                    : approved && step === lastStep
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                      : 'bg-indigo-500/15 text-indigo-300 border border-indigo-400/30'
                }`}
              >
                {current.role} · Step {step + 1} of {DEMO_STAGES.length}
              </span>
              <h3 className="text-xl font-semibold text-white">{current.title}</h3>
              <p className="text-sm text-zinc-300 mt-1.5 leading-relaxed">{current.detail}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {current.needsApproval && !approved ? (
                <button
                  type="button"
                  onClick={handleApprove}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-emerald-400 text-black hover:bg-emerald-300 transition cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Approve Proposal v1 (Manual Export)
                </button>
              ) : step < lastStep ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-white text-black hover:bg-zinc-200 transition cursor-pointer"
                >
                  {step === 0 ? <Play className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  {step === 0 ? 'Start simulation' : 'Next step'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Complete — Zero Unapproved Actions
                </span>
              )}

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border border-white/[0.12] bg-white/[0.04] text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="min-w-0 md:col-span-5 p-5 rounded-xl bg-[#090a0f] border border-white/[0.08] flex flex-col justify-between gap-3">
            <div className="text-xs font-medium text-zinc-400">
              Example activity log
            </div>
            <div className="p-4 rounded-xl bg-[#11131b] border border-white/[0.07] font-mono text-xs text-emerald-300 leading-relaxed">
              &gt; {current.output}
            </div>
            <div className="text-xs text-zinc-500">
              Interactive browser preview using sample data only — nothing is sent or saved externally.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
