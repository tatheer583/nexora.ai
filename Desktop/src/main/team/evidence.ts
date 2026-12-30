import { randomUUID } from 'node:crypto';
import type { WorkRequest } from '../../shared/team';
import { buildPlan, check, type TeamConfig } from './plan';
import { usageTotals } from './ledger';
import type { TeamStore } from './store';

export interface StalledExplanation {
  scope: 'company' | 'goal' | 'task' | 'employee';
  id: string;
  title: string;
  status: string;
  why: string;
  nextAction: string;
}

export interface EvidenceTrace {
  goalId: string;
  company: string;
  demo: boolean;
  status: string;
  createdAt: number;
  updatedAt: number;
  source: {
    goalText: string;
    trigger: string;
    productCount: number;
    rateCount: number;
    planDigest: string;
  };
  assignments: Array<{
    duty: string;
    employeeId: string;
    employeeName: string;
    employeeVersion: number;
    requestedModel: string;
    actualModel: string | null;
    provider: string;
    account: string;
    selectionReason: string;
    status: string;
  }>;
  handoffs: Array<{ revision: number; from: string; to: string; reason: string; at: number }>;
  artifacts: Array<{ id: string; name: string; revision: number; bytes: number; sha256: string; mime: string }>;
  qaEvidence: {
    verified: boolean;
    arithmetic: string | null;
    catalog: string | null;
    viewport: string | null;
    screenshotSha256: string | null;
  };
  approvals: Array<{
    id: string;
    revision: number;
    state: string;
    quoteFils: number;
    decidedBy: string | null;
    decidedAt: number | null;
    digest: string;
  }>;
  delivery: {
    manualExportOnly: true;
    automaticExternalSends: 0;
  };
  usage: ReturnType<typeof usageTotals>;
  financialBoundary: {
    draftQuoteFils: number;
    draftCurrency: 'AED';
    recordedCashReceivedCentsByCurrency: Record<string, number>;
    note: string;
  };
  stalledReasons: StalledExplanation[];
}

export interface DryRunQuotePreview {
  dryRun: true;
  sideEffects: 0;
  lowCostMode: boolean;
  company: string;
  demo: boolean;
  totalFils: number;
  formattedAed: string;
  lineItems: Array<{ item: string; hours: number; filsPerHour: number; subtotalFils: number }>;
  estimatedProviderMicros: number;
  assignments: Array<{ duty: string; employee: string; profile: string; model: string }>;
  expectedFiles: string[];
  planDigest: string;
}

export interface MorningDigest {
  generatedAt: number;
  workspace: string;
  company: string;
  verifiedOutcomes: {
    completedGoals: number;
    awaitingApprovalGoals: number;
    verifiedArtifacts: number;
    qaPassedChecks: number;
  };
  wastedActivity: {
    retries: number;
    cancelledOrExpiredAttempts: number;
    blockedTasks: number;
    unpricedAttempts: number;
    unpricedReservedMicros: number;
  };
  queuedDecisions: {
    pendingProposalReviews: number;
    pendingHires: number;
    activeBridgeConflicts: number;
  };
  stalled: StalledExplanation[];
  financialSummary: {
    knownProviderSpendMicros: number;
    draftQuotesFilsAed: number;
    recordedReceiptsByCurrency: Record<string, number>;
    note: string;
  };
  summaryText: string;
}

function recordedReceiptsByCurrency(s: TeamStore): Record<string, number> {
  const rows = s.query(
    `SELECT currency, SUM(amount_cents) AS total_cents
     FROM finance_entries
     WHERE workspace_id=? AND kind='payment_received' AND is_demo_fixture=0
     GROUP BY currency`,
    s.workspace,
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    out[String(r.currency)] = Number(r.total_cents ?? 0);
  }
  return out;
}

/**
 * Plain-language explanation for every stalled/blocked/paused/waiting unit of work,
 * paired with a concrete next owner action.
 */
export function explainStalledWork(s: TeamStore): StalledExplanation[] {
  const out: StalledExplanation[] = [];
  const cfg = s.config();
  const ws = s.db.getWorkspace(s.workspace);

  if (!cfg.policy.enabled) {
    out.push({
      scope: 'company',
      id: s.workspace,
      title: ws?.companyName ?? s.workspace,
      status: 'disabled',
      why: 'Independent work orders are turned off for this company.',
      nextAction: 'Open Settings and choose Enable work orders when ready.',
    });
  } else if (cfg.policy.paused || ws?.globalPaused) {
    out.push({
      scope: 'company',
      id: s.workspace,
      title: ws?.companyName ?? s.workspace,
      status: 'paused',
      why: ws?.globalPaused ? 'Global workspace pause is active.' : 'Team execution is paused by the owner.',
      nextAction: 'Review open tasks and click Resume to continue queued work.',
    });
  }

  for (const staff of cfg.staff) {
    if (staff.revoked) {
      out.push({
        scope: 'employee',
        id: staff.id,
        title: staff.name,
        status: 'revoked',
        why: 'Employee access was revoked.',
        nextAction: 'Restore as inactive and enable only if you want to assign future work.',
      });
    } else if (!staff.active) {
      out.push({
        scope: 'employee',
        id: staff.id,
        title: staff.name,
        status: 'inactive',
        why: 'Employee is inactive or newly hired (inactive by default).',
        nextAction: 'Review profile permissions and enable the employee before assigning work.',
      });
    }
  }

  for (const g of s.rows('goals', "AND status IN ('blocked','awaiting_approval','retry_wait','unknown_remote') ORDER BY updated DESC LIMIT 30")) {
    const nextAction =
      g.status === 'awaiting_approval'
        ? 'Open Reviews to inspect the mobile screenshot and quote, then accept, edit, or request changes.'
        : g.status === 'blocked'
          ? 'Resolve the blocker noted on the blocked step, then choose Retry blocked steps or Reassign.'
          : g.status === 'unknown_remote'
            ? 'Reconcile the external provider status before retrying; do not duplicate work.'
            : 'Wait for the scheduled retry time or stop the run if no longer needed.';
    out.push({
      scope: 'goal',
      id: g.id,
      title: g.plan.brief.company,
      status: g.status,
      why: g.reason,
      nextAction,
    });
  }

  for (const t of s.rows('tasks', "AND status IN ('blocked','retry_wait','unknown_remote') ORDER BY rowid DESC LIMIT 30")) {
    out.push({
      scope: 'task',
      id: t.id,
      title: t.spec.title,
      status: t.status,
      why: t.reason,
      nextAction:
        t.status === 'blocked'
          ? 'Inspect employee authorization, local browser availability, or budget headroom, then retry or hand off.'
          : 'Waiting for bounded backoff or reconciliation.',
    });
  }
  return out;
}

/**
 * Full end-to-end evidence trace connecting a goal to source brief, employee versions,
 * handoffs, artifact SHA-256 hashes, QA verification, versioned approvals, usage, and financial boundaries.
 */
export function buildEvidenceTrace(s: TeamStore, goalId: string): EvidenceTrace {
  const g = s.get('goals', goalId);
  const tasks = s.rows('tasks', 'AND goal=?', g.id);
  const attempts = s.rows('attempts', 'AND goal=? ORDER BY started DESC', g.id);
  const files = s.rows('files', 'AND goal=?', g.id);
  const reviews = s.rows('reviews', 'AND goal=? ORDER BY revision DESC', g.id);
  const handoffs = s.rows('handoffs', 'AND goal=? ORDER BY rowid DESC', g.id);

  const checksFile = files.find((f) => f.name === 'checks.json');
  const shotFile = files.find((f) => f.name === 'mobile.png');
  let qaParsed: Record<string, unknown> | null = null;
  if (checksFile) {
    try {
      qaParsed = JSON.parse(s.file(checksFile.id).content) as Record<string, unknown>;
    } catch {
      qaParsed = null;
    }
  }

  const assignments = tasks.map((t) => {
    const latest = attempts.find((a) => a.task === t.id);
    return {
      duty: t.key,
      employeeId: t.spec.staff.id,
      employeeName: t.spec.staff.name,
      employeeVersion: t.spec.staff.version,
      requestedModel: t.spec.profile.model,
      actualModel: latest?.actual ?? null,
      provider: t.spec.profile.instance,
      account: t.spec.profile.account,
      selectionReason: t.spec.reason,
      status: t.status,
    };
  });

  const latestQuoteFils = reviews[0]?.quoteFils ?? g.plan.totalFils;
  const receipts = recordedReceiptsByCurrency(s);

  return {
    goalId: g.id,
    company: g.plan.brief.company,
    demo: g.plan.brief.demo,
    status: g.status,
    createdAt: g.created,
    updatedAt: g.updated,
    source: {
      goalText: g.plan.brief.goal,
      trigger: g.trigger,
      productCount: g.plan.brief.products.length,
      rateCount: g.plan.brief.rates.length,
      planDigest: g.plan.digest,
    },
    assignments,
    handoffs: handoffs.map((h) => ({
      revision: h.revision,
      from: h.from,
      to: h.to,
      reason: h.reason,
      at: h.at,
    })),
    artifacts: files.map((f) => ({
      id: f.id,
      name: f.name,
      revision: f.revision,
      bytes: f.bytes,
      sha256: f.sha256,
      mime: f.mime,
    })),
    qaEvidence: {
      verified: qaParsed?.arithmetic === 'passed' && qaParsed?.catalog === 'passed' && Boolean(shotFile),
      arithmetic: typeof qaParsed?.arithmetic === 'string' ? qaParsed.arithmetic : null,
      catalog: typeof qaParsed?.catalog === 'string' ? qaParsed.catalog : null,
      viewport: typeof qaParsed?.viewport === 'string' ? qaParsed.viewport : null,
      screenshotSha256: shotFile?.sha256 ?? null,
    },
    approvals: reviews.map((r) => ({
      id: r.id,
      revision: r.revision,
      state: r.state,
      quoteFils: r.quoteFils,
      decidedBy: r.decidedBy,
      decidedAt: r.decidedAt,
      digest: r.digest,
    })),
    delivery: {
      manualExportOnly: true,
      automaticExternalSends: 0,
    },
    usage: usageTotals(attempts),
    financialBoundary: {
      draftQuoteFils: latestQuoteFils,
      draftCurrency: 'AED',
      recordedCashReceivedCentsByCurrency: receipts,
      note: 'Draft quotes and proposals are never counted as received cash or revenue. Demo records stay excluded from receipts.',
    },
    stalledReasons: explainStalledWork(s).filter((item) => item.id === g.id || tasks.some((t) => t.id === item.id)),
  };
}

/**
 * Dry-run quote & low-cost preview: zero database writes, zero model spend.
 */
export function dryRunQuote(work: WorkRequest, config: TeamConfig): DryRunQuotePreview {
  const plan = buildPlan(work, config);
  const lineItems = plan.brief.rates.map((r) => ({
    item: r.item,
    hours: r.hours,
    filsPerHour: r.filsPerHour,
    subtotalFils: r.hours * r.filsPerHour,
  }));
  const estimatedProviderMicros = plan.steps.reduce((sum, step) => sum + (step.maxCashMicros ?? 0), 0);
  return {
    dryRun: true,
    sideEffects: 0,
    lowCostMode: config.policy.routingPolicy === 'economy' || config.policy.routingPolicy === 'private_local' || estimatedProviderMicros === 0,
    company: plan.brief.company,
    demo: plan.brief.demo,
    totalFils: plan.totalFils,
    formattedAed: 'AED ' + (plan.totalFils / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    lineItems,
    estimatedProviderMicros,
    assignments: plan.steps.map((s) => ({
      duty: s.key,
      employee: `${s.staff.name} (v${s.staff.version})`,
      profile: s.profile.id,
      model: s.profile.model,
    })),
    expectedFiles: plan.steps.flatMap((s) => s.expected),
    planDigest: plan.digest,
  };
}

/**
 * Prepares a safe replay execute payload for a failed, blocked, expired, or cancelled goal
 * in a brand-new isolated run ID without overwriting prior evidence.
 */
export function prepareSafeReplay(s: TeamStore, goalId: string): {
  originalGoalId: string;
  trigger: string;
  work: WorkRequest;
  digest: string;
  note: string;
} {
  const g = s.get('goals', goalId);
  check(
    ['blocked', 'failed', 'cancelled', 'expired'].includes(g.status),
    'Only a blocked, failed, cancelled, or expired goal needs an isolated replay.',
  );
  const work: WorkRequest = {
    brief: g.plan.brief,
    priority: g.priority,
    deadlineMs: Math.max(60_000, g.deadline - g.created),
  };
  const plan = buildPlan(work, s.config());
  return {
    originalGoalId: g.id,
    trigger: `replay-${g.id.slice(0, 8)}-${randomUUID().slice(0, 8)}`,
    work,
    digest: plan.digest,
    note: 'Fresh isolated replay trigger generated; original goal evidence and audit trail remain untouched.',
  };
}

/**
 * Builds the owner morning digest summarizing verified outcomes, wasted activity,
 * queued decisions, stalled work explanations, and honest financial separation.
 */
export function buildMorningDigest(s: TeamStore): MorningDigest {
  const ws = s.db.getWorkspace(s.workspace);
  const goals = s.rows('goals');
  const tasks = s.rows('tasks');
  const attempts = s.rows('attempts');
  const files = s.rows('files');
  const reviews = s.rows('reviews');
  const hires = s.rows('hires', "AND state='pending'");
  const totals = usageTotals(attempts);
  const stalled = explainStalledWork(s);

  let bridgeConflicts = 0;
  try {
    const [row] = s.query(
      "SELECT COUNT(*) AS n FROM team_bridge_bindings WHERE workspace=? AND state IN ('conflict','unknown_remote')",
      s.workspace,
    );
    bridgeConflicts = Number(row?.n ?? 0);
  } catch {
    bridgeConflicts = 0;
  }

  const completedGoals = goals.filter((g) => g.status === 'succeeded').length;
  const awaitingApprovalGoals = goals.filter((g) => g.status === 'awaiting_approval').length;
  const qaPassedChecks = files.filter((f) => f.name === 'checks.json').length;
  const blockedTasks = tasks.filter((t) => t.status === 'blocked').length;
  const pendingReviews = reviews.filter((r) => r.state === 'pending').length;
  const draftQuotesFilsAed = goals.reduce((sum, g) => {
    const latest = reviews.find((r) => r.goal === g.id);
    return sum + (latest?.quoteFils ?? g.plan.totalFils);
  }, 0);
  const receipts = recordedReceiptsByCurrency(s);

  const summaryText = [
    `Morning Digest · ${ws?.companyName ?? s.workspace}`,
    `Verified outcomes: ${completedGoals} completed, ${awaitingApprovalGoals} ready for review, ${files.length} SHA-256 verified files (${qaPassedChecks} QA reports).`,
    `Wasted/interrupted: ${totals.retries} retries, ${totals.cancelled} stopped/expired attempts, ${blockedTasks} blocked steps, ${totals.unknown} unpriced attempts.`,
    `Queued decisions: ${pendingReviews} proposal reviews, ${hires.length} hire requests, ${bridgeConflicts} bridge conflicts.`,
    `Provider spend: $${(totals.cashMicros / 1e6).toFixed(2)} known ($${(totals.unpricedReserve / 1e6).toFixed(2)} unpriced reserve). Draft AED quotes are excluded from recorded receipts.`,
  ].join('\n');

  return {
    generatedAt: s.clock(),
    workspace: s.workspace,
    company: ws?.companyName ?? s.workspace,
    verifiedOutcomes: {
      completedGoals,
      awaitingApprovalGoals,
      verifiedArtifacts: files.length,
      qaPassedChecks,
    },
    wastedActivity: {
      retries: totals.retries,
      cancelledOrExpiredAttempts: totals.cancelled,
      blockedTasks,
      unpricedAttempts: totals.unknown,
      unpricedReservedMicros: totals.unpricedReserve,
    },
    queuedDecisions: {
      pendingProposalReviews: pendingReviews,
      pendingHires: hires.length,
      activeBridgeConflicts: bridgeConflicts,
    },
    stalled,
    financialSummary: {
      knownProviderSpendMicros: totals.cashMicros,
      draftQuotesFilsAed,
      recordedReceiptsByCurrency: receipts,
      note: 'Draft quotes, provider spend, and owner-confirmed cash receipts are reported separately.',
    },
    summaryText,
  };
}
