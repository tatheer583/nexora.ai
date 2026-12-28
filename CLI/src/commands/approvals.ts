import type { BusinessService, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';
import { writeExclusivePrivateFile } from './pathGuard';

export function handleApprovalsList(
  business: BusinessService,
  workspaceId: string,
  asJson: boolean,
): CliResult {
  const proposals = business.listProposals(workspaceId);
  const pending = proposals.filter((p) => p.status === 'pending_approval');
  const payload = {
    total: proposals.length,
    pendingCount: pending.length,
    items: proposals.map((p) => ({
      id: p.id,
      version: p.version,
      title: p.title,
      targetBuyer: p.targetBuyer,
      status: p.status,
      estimatedPriceUsd: p.estimatedPriceUsd,
      isDemoFixture: p.isDemoFixture,
    })),
  };
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(payload, null, 2) + '\n', stderr: '' };
  }
  if (proposals.length === 0) {
    return { code: 0, stdout: 'No proposal drafts waiting for approval.\n', stderr: '' };
  }
  const lines = [`Approvals (${pending.length} pending / ${proposals.length} total):`];
  for (const p of proposals) {
    const demo = p.isDemoFixture ? ' [DEMO]' : '';
    lines.push(`  [${p.status}] ${p.id}${demo}  v${p.version} ${p.title} ($${p.estimatedPriceUsd})`);
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleApprovalsShow(
  business: BusinessService,
  workspaceId: string,
  proposalId: string,
  asJson: boolean,
): CliResult {
  const prop = business.listProposals(workspaceId).find((p) => p.id === proposalId);
  if (!prop) {
    return { code: 1, stdout: '', stderr: `Proposal not found: ${proposalId}\n` };
  }
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(prop, null, 2) + '\n', stderr: '' };
  }
  const lines = [
    `Proposal ${prop.id} (v${prop.version} · ${prop.status})${prop.isDemoFixture ? ' [DEMO]' : ''}`,
    `  Title:  ${prop.title}`,
    `  Buyer:  ${prop.targetBuyer}`,
    `  Source: ${prop.targetUrl}`,
    `  Price:  ${prop.currency} ${prop.estimatedPriceUsd}`,
    `  Scope:  ${prop.scopeSummary}`,
    '',
    prop.body,
  ];
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleApprovalsDecide(
  business: BusinessService,
  workspaceId: string,
  actorRole: WorkspaceRole,
  opts: {
    proposalId: string;
    versionRaw?: string;
    decision: 'approved' | 'rejected' | 'snoozed';
    note?: string;
  },
  asJson: boolean,
): CliResult {
  const versionRaw = (opts.versionRaw || '').trim();
  if (!/^[1-9]\d*$/.test(versionRaw)) {
    return {
      code: 1,
      stdout: '',
      stderr: 'Specify the reviewed draft version with --version <positive-integer>.\n',
    };
  }
  const version = Number(versionRaw);
  try {
    const updated = business.decideProposal(
      workspaceId,
      opts.proposalId,
      version,
      opts.decision,
      actorRole,
      'Owner (CLI)',
      opts.note?.trim() || '',
    );
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(updated, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Proposal ${updated.id} (v${updated.version}) marked ${updated.status}. Manual copy/export only — zero automatic sending.\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}

export function handleApprovalsExport(
  business: BusinessService,
  workspaceId: string,
  opts: { proposalId: string; outPath?: string },
  asJson: boolean,
): CliResult {
  try {
    const exported = business.exportApprovedProposalMarkdown(workspaceId, opts.proposalId);
    let savedPath: string | null = null;
    if (opts.outPath) {
      savedPath = writeExclusivePrivateFile(opts.outPath, exported.markdown);
    }
    if (asJson) {
      return {
        code: 0,
        stdout: JSON.stringify(
          {
            proposalId: opts.proposalId,
            title: exported.title,
            version: exported.version,
            outPath: savedPath,
            markdown: savedPath ? undefined : exported.markdown,
          },
          null,
          2,
        ) + '\n',
        stderr: '',
      };
    }
    if (savedPath) {
      return {
        code: 0,
        stdout: `Exported approved proposal ${opts.proposalId} (v${exported.version}) to ${savedPath}\n`,
        stderr: '',
      };
    }
    return { code: 0, stdout: exported.markdown, stderr: '' };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e?.code === 'EEXIST') {
      return { code: 1, stdout: '', stderr: 'Refusing to overwrite an existing file. Choose a new --out path.\n' };
    }
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
