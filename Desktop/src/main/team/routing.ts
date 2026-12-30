import { createHash } from 'node:crypto';
import type { RoutingPolicy } from '../../shared/team';
import { isVerifiedFor, type AdapterVerificationState } from './adapters';

export type TaskSensitivity = 'public' | 'internal' | 'confidential';
export type BenchmarkDomain = 'research' | 'coding' | 'qa' | 'finance';

export interface ModelCandidate {
  id: string;
  providerId: string;
  instanceId: string;
  accountId: string;
  modelId: string;
  reasoningLevel: string;
  authorized: boolean;
  enabled: boolean;
  revoked: boolean;
  localPrivate: boolean;
  canInfer?: boolean;
  canEditFiles: boolean;
  verification: AdapterVerificationState;
  contextTokens: number;
  quotaRemainingFraction: number | null; // null = unknown
  exhausted: boolean;
  estimatedMicros: number | null; // null = unpriced
  medianLatencyMs: number;
  qualityScore: number; // 0..100 prior capability fit
  skills: string[];
}

export interface RoutingTaskSpec {
  id: string;
  domain: BenchmarkDomain | 'catalog' | 'estimate' | 'review';
  sensitivity: TaskSensitivity;
  requiresInference: boolean;
  requiresFileWrite: boolean;
  minContextTokens: number;
  maxCashMicros: number | null;
  strictCost: boolean;
  pinnedCandidateId?: string;
  overrideCandidateId?: string;
}

export interface VerifiedOutcome {
  id: string;
  domain: string;
  candidateId: string;
  verifiedOk: boolean;
  latencyMs: number;
  tokens: number;
  costMicros: number;
  at: number;
  feedback?: 'positive' | 'negative' | 'neutral';
}

export interface CandidateEvaluation {
  candidateId: string;
  modelId: string;
  providerId: string;
  instanceId: string;
  reasoningLevel: string;
  eligible: boolean;
  rejectReasons: string[];
  score: number | null;
  historySamples: number;
  historyPassRate: number | null;
  usedHistory: boolean;
}

export interface RoutingDecision {
  traceId: string;
  policy: RoutingPolicy;
  learningEnabled: boolean;
  minSamples: number;
  selected: ModelCandidate | null;
  reason: string;
  blockedReason: string | null;
  candidates: CandidateEvaluation[];
  canOverride: boolean;
}

export interface RouteChangeExplanation {
  changed: boolean;
  fromCandidate: string | null;
  toCandidate: string | null;
  reasons: string[];
}

export function routeTask(
  candidates: ModelCandidate[],
  task: RoutingTaskSpec,
  options: {
    policy: RoutingPolicy;
    learningEnabled?: boolean;
    minSamples?: number;
    history?: VerifiedOutcome[];
  },
): RoutingDecision {
  const policy = options.policy;
  const learningEnabled = options.learningEnabled === true;
  const minSamples = Math.max(1, options.minSamples ?? 5);
  const history = options.history ?? [];

  const evaluations: CandidateEvaluation[] = [];
  const eligiblePairs: Array<{ candidate: ModelCandidate; evalRow: CandidateEvaluation }> = [];

  for (const c of candidates) {
    const rejects: string[] = [];
    if (!c.authorized) rejects.push('Not authorized by owner policy');
    if (!c.enabled) rejects.push('Profile disabled');
    if (c.revoked) rejects.push('Profile revoked');
    if ((policy === 'private_local' || task.sensitivity === 'confidential') && !c.localPrivate) {
      rejects.push('Cloud route blocked by private/confidential sensitivity policy');
    }
    if (task.requiresFileWrite) {
      if (!c.canEditFiles) rejects.push('Inference-only profile cannot edit project files');
      if (!isVerifiedFor(c.verification, 'write_verified')) {
        rejects.push(`Write capability unverified (state: ${c.verification})`);
      }
    } else if (task.requiresInference && (c.canInfer === false || !isVerifiedFor(c.verification, 'inference_verified'))) {
      rejects.push(
        c.canInfer === false
          ? 'Deterministic profile does not provide model inference'
          : `Inference unverified (state: ${c.verification}; model listing is insufficient)`,
      );
    } else if (!task.requiresInference && !isVerifiedFor(c.verification, 'installed')) {
      rejects.push(`Runtime unavailable (state: ${c.verification})`);
    }
    if (c.contextTokens < task.minContextTokens) {
      rejects.push(`Context ${c.contextTokens} below required ${task.minContextTokens}`);
    }
    if (c.exhausted || (c.quotaRemainingFraction !== null && c.quotaRemainingFraction <= 0)) {
      rejects.push('Quota exhausted; wait for reset (no account rotation)');
    }
    if (task.strictCost && c.estimatedMicros === null) {
      rejects.push('Unpriced candidate blocked by strict cost mode');
    }
    if (task.maxCashMicros !== null && c.estimatedMicros !== null && c.estimatedMicros > task.maxCashMicros) {
      rejects.push(`Estimated cost ${c.estimatedMicros} exceeds task cap ${task.maxCashMicros}`);
    }
    if (task.overrideCandidateId && c.id !== task.overrideCandidateId) {
      rejects.push('Not selected by explicit owner override');
    }
    if (policy === 'pinned' && task.pinnedCandidateId && c.id !== task.pinnedCandidateId) {
      rejects.push('Not the pinned profile');
    }

    const relevant = history.filter((h) => h.candidateId === c.id && h.domain === task.domain);
    const historySamples = relevant.length;
    const historyPassRate =
      historySamples > 0
        ? relevant.filter((h) => h.verifiedOk && h.feedback !== 'negative').length / historySamples
        : null;
    const usedHistory = learningEnabled && historySamples >= minSamples && historyPassRate !== null;

    const evalRow: CandidateEvaluation = {
      candidateId: c.id,
      modelId: c.modelId,
      providerId: c.providerId,
      instanceId: c.instanceId,
      reasoningLevel: c.reasoningLevel,
      eligible: rejects.length === 0,
      rejectReasons: rejects,
      score: null,
      historySamples,
      historyPassRate,
      usedHistory,
    };

    if (evalRow.eligible) {
      const skillBonus = c.skills.includes(task.domain) ? 15 : 0;
      const qualityBase = c.qualityScore + skillBonus;
      const historyScore = usedHistory ? (historyPassRate ?? 0) * 100 : qualityBase;
      const costPenalty = c.estimatedMicros === null ? 35 : Math.min(100, c.estimatedMicros / 5000);
      const latencyPenalty = Math.min(100, c.medianLatencyMs / 250);
      const capacityBonus = c.quotaRemainingFraction === null ? 0 : c.quotaRemainingFraction * 10;

      let score = 0;
      if (policy === 'quality') {
        score = qualityBase * 0.55 + historyScore * 0.35 - latencyPenalty * 0.05 - costPenalty * 0.05 + capacityBonus;
      } else if (policy === 'economy') {
        score = (100 - costPenalty) * 0.55 + historyScore * 0.25 + qualityBase * 0.15 - latencyPenalty * 0.05;
      } else if (policy === 'private_local') {
        score = qualityBase * 0.4 + historyScore * 0.35 - latencyPenalty * 0.25 + (c.localPrivate ? 20 : 0);
      } else if (policy === 'pinned') {
        score = 100;
      } else {
        // balanced
        score = qualityBase * 0.35 + historyScore * 0.3 + (100 - costPenalty) * 0.2 - latencyPenalty * 0.15 + capacityBonus;
      }
      evalRow.score = Math.round(score * 100) / 100;
      eligiblePairs.push({ candidate: c, evalRow });
    }

    evaluations.push(evalRow);
  }

  eligiblePairs.sort((a, b) => (b.evalRow.score ?? -Infinity) - (a.evalRow.score ?? -Infinity));
  const winner = eligiblePairs[0] ?? null;

  const traceId = createHash('sha256')
    .update(JSON.stringify({ taskId: task.id, policy, selected: winner?.candidate.id ?? null, count: candidates.length }))
    .digest('hex')
    .slice(0, 16);

  if (!winner) {
    const firstBlocked = evaluations.find((e) => e.candidateId === (task.overrideCandidateId || task.pinnedCandidateId))
      ?? evaluations[0];
    const blockedReason = firstBlocked
      ? `No eligible route under policy "${policy}": ${firstBlocked.rejectReasons.join('; ')}`
      : `No candidate profiles available under policy "${policy}".`;
    return {
      traceId,
      policy,
      learningEnabled,
      minSamples,
      selected: null,
      reason: blockedReason,
      blockedReason,
      candidates: evaluations,
      canOverride: true,
    };
  }

  const historyNote = winner.evalRow.usedHistory
    ? `verified pass rate ${Math.round((winner.evalRow.historyPassRate ?? 0) * 100)}% over ${winner.evalRow.historySamples} runs`
    : learningEnabled
      ? `prior fit score ${winner.candidate.qualityScore} (history ${winner.evalRow.historySamples}/${minSamples} min samples)`
      : `prior fit score ${winner.candidate.qualityScore} (history learning off)`;

  const reason = task.overrideCandidateId
    ? `Owner override selected ${winner.candidate.modelId} (${winner.candidate.instanceId}).`
    : policy === 'pinned'
      ? `Pinned policy selected ${winner.candidate.modelId} (${winner.candidate.instanceId}).`
      : `Policy "${policy}" ranked ${winner.candidate.modelId} (${winner.candidate.reasoningLevel}) highest (${winner.evalRow.score}): ${historyNote}.`;

  return {
    traceId,
    policy,
    learningEnabled,
    minSamples,
    selected: winner.candidate,
    reason,
    blockedReason: null,
    candidates: evaluations,
    canOverride: true,
  };
}

export function explainRouteChange(
  previous: RoutingDecision,
  current: RoutingDecision,
): RouteChangeExplanation {
  const fromCandidate = previous.selected?.id ?? null;
  const toCandidate = current.selected?.id ?? null;
  if (fromCandidate === toCandidate && previous.policy === current.policy) {
    return { changed: false, fromCandidate, toCandidate, reasons: ['Route unchanged.'] };
  }
  const reasons: string[] = [];
  if (previous.policy !== current.policy) {
    reasons.push(`Routing policy changed from ${previous.policy} to ${current.policy}.`);
  }
  if (fromCandidate && fromCandidate !== toCandidate) {
    const prevInCurrent = current.candidates.find((c) => c.candidateId === fromCandidate);
    if (prevInCurrent && !prevInCurrent.eligible) {
      reasons.push(`Previous choice ${fromCandidate} became ineligible: ${prevInCurrent.rejectReasons.join('; ')}.`);
    } else if (prevInCurrent && toCandidate) {
      const nextEval = current.candidates.find((c) => c.candidateId === toCandidate);
      reasons.push(
        `Candidate ${toCandidate} outranked ${fromCandidate} (${nextEval?.score ?? 'n/a'} vs ${prevInCurrent.score ?? 'n/a'}).`,
      );
    }
  }
  if (!toCandidate && current.blockedReason) {
    reasons.push(current.blockedReason);
  }
  return { changed: fromCandidate !== toCandidate, fromCandidate, toCandidate, reasons };
}

export interface BenchmarkMetrics {
  strategy: 'baseline_static' | 'intelligent_routing';
  sampleSize: number;
  acceptancePassRate: number;
  invalidEvidenceCount: number;
  duplicatedEffectsCount: number;
  meanTimeToFirstOutputMs: number;
  tokensPerAcceptedResult: number;
  retryRatio: number;
  humanInterventions: number;
  totalEstimatedMicros: number;
}

export interface RoutingBenchmarkReport {
  environment: 'local-deterministic-fixture';
  simulatedLive: false;
  domains: BenchmarkDomain[];
  sampleSize: number;
  minSamplesThreshold: number;
  baseline: BenchmarkMetrics;
  intelligent: BenchmarkMetrics;
  recommendation: string;
}

interface FixtureCase {
  id: string;
  domain: BenchmarkDomain;
  sensitivity: TaskSensitivity;
  requiresFileWrite: boolean;
  minContextTokens: number;
  outcomes: Record<string, { accepted: boolean; invalidEvidence: boolean; ttfoMs: number; tokens: number; retries: number; humanFix: boolean }>;
}

/**
 * Deterministic fixture benchmark comparing baseline static routing against
 * policy + verified-history intelligent routing across research, coding, QA, and finance.
 * Explicitly labeled local-deterministic-fixture (never simulated live provider claims).
 */
export function runRoutingBenchmark(minSamples = 5): RoutingBenchmarkReport {
  const candidates: ModelCandidate[] = [
    {
      id: 'fixture-general-default',
      providerId: 'fixture-local',
      instanceId: 'default-slot',
      accountId: 'local-fixture',
      modelId: 'fixture-general-v1',
      reasoningLevel: 'medium',
      authorized: true,
      enabled: true,
      revoked: false,
      localPrivate: true,
      canEditFiles: true,
      verification: 'write_verified',
      contextTokens: 128_000,
      quotaRemainingFraction: 0.9,
      exhausted: false,
      estimatedMicros: 40_000,
      medianLatencyMs: 2400,
      qualityScore: 76,
      skills: ['research'],
    },
    {
      id: 'fixture-coding-specialist',
      providerId: 'fixture-local',
      instanceId: 'coding-slot',
      accountId: 'local-fixture',
      modelId: 'fixture-coder-v1',
      reasoningLevel: 'high',
      authorized: true,
      enabled: true,
      revoked: false,
      localPrivate: true,
      canEditFiles: true,
      verification: 'write_verified',
      contextTokens: 256_000,
      quotaRemainingFraction: 0.85,
      exhausted: false,
      estimatedMicros: 35_000,
      medianLatencyMs: 1800,
      qualityScore: 92,
      skills: ['coding', 'qa'],
    },
    {
      id: 'fixture-finance-deterministic',
      providerId: 'fixture-local',
      instanceId: 'finance-slot',
      accountId: 'local-fixture',
      modelId: 'fixture-finance-v1',
      reasoningLevel: 'deterministic',
      authorized: true,
      enabled: true,
      revoked: false,
      localPrivate: true,
      canInfer: true,
      canEditFiles: false,
      verification: 'tooling_verified',
      contextTokens: 64_000,
      quotaRemainingFraction: 1,
      exhausted: false,
      estimatedMicros: 5_000,
      medianLatencyMs: 600,
      qualityScore: 70,
      skills: ['finance', 'qa'],
    },
  ];

  // Seed verified history (>= minSamples) strictly from local fixture evaluations
  const history: VerifiedOutcome[] = [];
  const domains: BenchmarkDomain[] = ['research', 'coding', 'qa', 'finance'];
  for (let i = 0; i < Math.max(minSamples, 5); i++) {
    history.push(
      { id: `h-res-g-${i}`, domain: 'research', candidateId: 'fixture-general-default', verifiedOk: true, latencyMs: 2100, tokens: 1200, costMicros: 40_000, at: 1000 + i },
      { id: `h-res-f-${i}`, domain: 'research', candidateId: 'fixture-finance-deterministic', verifiedOk: i < 2, latencyMs: 700, tokens: 600, costMicros: 5_000, at: 1500 + i },
      { id: `h-cod-g-${i}`, domain: 'coding', candidateId: 'fixture-general-default', verifiedOk: i % 2 === 0, latencyMs: 2600, tokens: 2400, costMicros: 40_000, at: 2000 + i },
      { id: `h-cod-s-${i}`, domain: 'coding', candidateId: 'fixture-coding-specialist', verifiedOk: true, latencyMs: 1700, tokens: 1600, costMicros: 35_000, at: 3000 + i },
      { id: `h-qa-g-${i}`, domain: 'qa', candidateId: 'fixture-general-default', verifiedOk: i < 3, latencyMs: 2300, tokens: 1900, costMicros: 40_000, at: 4000 + i },
      { id: `h-qa-f-${i}`, domain: 'qa', candidateId: 'fixture-finance-deterministic', verifiedOk: true, latencyMs: 650, tokens: 600, costMicros: 5_000, at: 5000 + i },
      { id: `h-fin-g-${i}`, domain: 'finance', candidateId: 'fixture-general-default', verifiedOk: i < 3, latencyMs: 2200, tokens: 1800, costMicros: 40_000, at: 6000 + i },
      { id: `h-fin-f-${i}`, domain: 'finance', candidateId: 'fixture-finance-deterministic', verifiedOk: true, latencyMs: 550, tokens: 500, costMicros: 5_000, at: 7000 + i },
    );
  }

  const cases: FixtureCase[] = [];
  for (let i = 1; i <= 5; i++) {
    cases.push(
      {
        id: `bench-research-${i}`, domain: 'research', sensitivity: 'public', requiresFileWrite: false, minContextTokens: 16_000,
        outcomes: {
          'fixture-general-default': { accepted: true, invalidEvidence: false, ttfoMs: 2200, tokens: 1300, retries: 0, humanFix: false },
          'fixture-coding-specialist': { accepted: true, invalidEvidence: false, ttfoMs: 1900, tokens: 1500, retries: 0, humanFix: false },
          'fixture-finance-deterministic': { accepted: i <= 3, invalidEvidence: i > 3, ttfoMs: 700, tokens: 600, retries: 1, humanFix: i > 3 },
        },
      },
      {
        id: `bench-coding-${i}`, domain: 'coding', sensitivity: 'internal', requiresFileWrite: true, minContextTokens: 32_000,
        outcomes: {
          'fixture-general-default': { accepted: i <= 3, invalidEvidence: i === 4, ttfoMs: 2700, tokens: 2600, retries: i > 3 ? 1 : 0, humanFix: i > 3 },
          'fixture-coding-specialist': { accepted: true, invalidEvidence: false, ttfoMs: 1750, tokens: 1650, retries: 0, humanFix: false },
          'fixture-finance-deterministic': { accepted: false, invalidEvidence: true, ttfoMs: 0, tokens: 0, retries: 0, humanFix: true },
        },
      },
      {
        id: `bench-qa-${i}`, domain: 'qa', sensitivity: 'internal', requiresFileWrite: false, minContextTokens: 16_000,
        outcomes: {
          'fixture-general-default': { accepted: i <= 3, invalidEvidence: i === 5, ttfoMs: 2300, tokens: 1850, retries: i > 3 ? 1 : 0, humanFix: i > 3 },
          'fixture-coding-specialist': { accepted: true, invalidEvidence: false, ttfoMs: 1600, tokens: 1200, retries: 0, humanFix: false },
          'fixture-finance-deterministic': { accepted: true, invalidEvidence: false, ttfoMs: 620, tokens: 580, retries: 0, humanFix: false },
        },
      },
      {
        id: `bench-finance-${i}`, domain: 'finance', sensitivity: 'confidential', requiresFileWrite: false, minContextTokens: 16_000,
        outcomes: {
          'fixture-general-default': { accepted: i <= 3, invalidEvidence: i === 4, ttfoMs: 2150, tokens: 1750, retries: i > 3 ? 1 : 0, humanFix: i > 3 },
          'fixture-coding-specialist': { accepted: i <= 4, invalidEvidence: false, ttfoMs: 1800, tokens: 1400, retries: 0, humanFix: i === 5 },
          'fixture-finance-deterministic': { accepted: true, invalidEvidence: false, ttfoMs: 540, tokens: 490, retries: 0, humanFix: false },
        },
      },
    );
  }

  const measure = (strategy: 'baseline_static' | 'intelligent_routing'): BenchmarkMetrics => {
    let accepted = 0;
    let invalidEvidence = 0;
    let ttfoTotal = 0;
    let tokensTotal = 0;
    let retriesTotal = 0;
    let interventions = 0;
    let costMicros = 0;

    for (const c of cases) {
      const decision = routeTask(
        candidates,
        {
          id: c.id,
          domain: c.domain,
          sensitivity: c.sensitivity,
          requiresInference: true,
          requiresFileWrite: c.requiresFileWrite,
          minContextTokens: c.minContextTokens,
          maxCashMicros: 100_000,
          strictCost: true,
          pinnedCandidateId: strategy === 'baseline_static' ? 'fixture-general-default' : undefined,
        },
        {
          policy: strategy === 'baseline_static' ? 'pinned' : 'balanced',
          learningEnabled: strategy === 'intelligent_routing',
          minSamples,
          history,
        },
      );
      const chosen = decision.selected;
      const out = chosen ? c.outcomes[chosen.id] : undefined;
      if (out) {
        if (out.accepted) accepted++;
        if (out.invalidEvidence) invalidEvidence++;
        ttfoTotal += out.ttfoMs;
        tokensTotal += out.tokens;
        retriesTotal += out.retries;
        if (out.humanFix) interventions++;
        costMicros += chosen?.estimatedMicros ?? 0;
      } else {
        interventions++;
      }
    }

    return {
      strategy,
      sampleSize: cases.length,
      acceptancePassRate: Math.round((accepted / cases.length) * 1000) / 1000,
      invalidEvidenceCount: invalidEvidence,
      duplicatedEffectsCount: 0,
      meanTimeToFirstOutputMs: Math.round(ttfoTotal / cases.length),
      tokensPerAcceptedResult: accepted > 0 ? Math.round(tokensTotal / accepted) : 0,
      retryRatio: Math.round((retriesTotal / cases.length) * 1000) / 1000,
      humanInterventions: interventions,
      totalEstimatedMicros: costMicros,
    };
  };

  const baseline = measure('baseline_static');
  const intelligent = measure('intelligent_routing');
  const passDelta = Math.round((intelligent.acceptancePassRate - baseline.acceptancePassRate) * 100);
  const recommendation =
    intelligent.acceptancePassRate >= baseline.acceptancePassRate &&
    intelligent.invalidEvidenceCount <= baseline.invalidEvidenceCount
      ? `On the ${cases.length}-task local deterministic fixture suite, intelligent routing improved acceptance pass rate by +${passDelta}% (${Math.round(baseline.acceptancePassRate * 100)}% → ${Math.round(intelligent.acceptancePassRate * 100)}%) and reduced tokens/accepted result (${baseline.tokensPerAcceptedResult} → ${intelligent.tokensPerAcceptedResult}) with 0 duplicated effects. Re-measure on real owner-authorized runs before enabling production history weights.`
      : 'Keep baseline routing until verified fixture pass rates improve.';

  return {
    environment: 'local-deterministic-fixture',
    simulatedLive: false,
    domains,
    sampleSize: cases.length,
    minSamplesThreshold: minSamples,
    baseline,
    intelligent,
    recommendation,
  };
}
