import type { BusinessService, OpportunityRecord, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleSalesList(
  business: BusinessService,
  workspaceId: string,
  asJson: boolean,
): CliResult {
  const items = business.listOpportunities(workspaceId);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(items, null, 2) + '\n', stderr: '' };
  }
  if (items.length === 0) {
    return { code: 0, stdout: 'No opportunities recorded yet. Add one with: nexora sales add --kind posted --title "..." --buyer "..." --country "..." --evidence "..."\n', stderr: '' };
  }
  const lines = [`Opportunities (${items.length}):`];
  for (const o of items) {
    lines.push(
      `  [${o.kind}/${o.status}] ${o.id}  ${o.title} — ${o.buyer} (${o.country}, score=${o.score})`,
    );
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleSalesAdd(
  business: BusinessService,
  workspaceId: string,
  actorRole: WorkspaceRole,
  opts: {
    kind?: string;
    title?: string;
    buyer?: string;
    country?: string;
    industry?: string;
    url?: string;
    budget?: string;
    deadline?: string;
    eligibility?: string;
    evidence?: string;
  },
  asJson: boolean,
): CliResult {
  try {
    const res = business.createManualOpportunity(
      workspaceId,
      {
        kind: (opts.kind || 'posted').trim() as OpportunityRecord['kind'],
        title: opts.title || '',
        buyer: opts.buyer || '',
        country: opts.country || '',
        industry: opts.industry,
        sourceUrl: opts.url,
        budgetText: opts.budget,
        deadline: opts.deadline || null,
        eligibility: opts.eligibility as OpportunityRecord['eligibility'] | undefined,
        evidence: opts.evidence || '',
      },
      actorRole,
    );
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Opportunity ${res.action}: ${res.record.id} — ${res.record.title} (${res.record.kind}, score=${res.record.score})\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}

export function handleSalesDraft(
  business: BusinessService,
  workspaceId: string,
  opportunityId: string,
  actorRole: WorkspaceRole,
  asJson: boolean,
): CliResult {
  try {
    const res = business.draftProposalFromOpportunity(workspaceId, opportunityId, actorRole);
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `${res.created ? 'Created' : 'Opened existing'} proposal ${res.draft.id} (v${res.draft.version}, ${res.draft.status}): ${res.draft.title}\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
