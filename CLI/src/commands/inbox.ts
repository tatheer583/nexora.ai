import type { BusinessService } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleInboxCommand(
  business: BusinessService,
  workspaceId: string,
  asJson: boolean,
): CliResult {
  const inbox = business.getOwnerInbox(workspaceId);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(inbox, null, 2) + '\n', stderr: '' };
  }
  const lines = [
    `Owner Review Inbox (${inbox.totalActionable} item${inbox.totalActionable === 1 ? '' : 's'} needing attention):`,
    '',
    `Pending Proposal Approvals (${inbox.pendingProposals.length}):`,
    ...(inbox.pendingProposals.length
      ? inbox.pendingProposals.map(
          (p) => `  - ${p.id} (v${p.version}) ${p.title} — ${p.targetBuyer} (${p.currency} ${p.estimatedPriceUsd})`,
        )
      : ['  None']),
    '',
    `Waiting Workflow Approval Gates (${inbox.waitingWorkflowGates.length}):`,
    ...(inbox.waitingWorkflowGates.length
      ? inbox.waitingWorkflowGates.map(
          (g) => `  - ${g.runId} [gate=${g.gateId || 'approval'}] ${g.gateTitle}: ${g.instruction.slice(0, 72)}`,
        )
      : ['  None']),
    '',
    `Imported Colab Results (${inbox.importedColabResults.length}):`,
    ...(inbox.importedColabResults.length
      ? inbox.importedColabResults.map(
          (c) => `  - ${c.jobId} (${c.runtimePreference.toUpperCase()}) ${c.title} [imported ${c.importedAt?.slice(0, 10) || ''}]`,
        )
      : ['  None']),
    '',
    `Active Projects with Open Milestones (${inbox.activeProjectsWithOpenMilestones.length}):`,
    ...(inbox.activeProjectsWithOpenMilestones.length
      ? inbox.activeProjectsWithOpenMilestones.map(
          (p) => `  - ${p.projectId} [${p.status}] ${p.name} — ${p.openMilestones}/${p.totalMilestones} milestones open`,
        )
      : ['  None']),
  ];
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}
