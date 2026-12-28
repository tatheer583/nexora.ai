import type { BusinessService, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleProjectsList(
  business: BusinessService,
  workspaceId: string,
  asJson: boolean,
): CliResult {
  const projects = business.listProjects(workspaceId);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(projects, null, 2) + '\n', stderr: '' };
  }
  if (projects.length === 0) {
    return { code: 0, stdout: 'No active client projects yet. Confirm an open posted opportunity with: nexora projects win <opportunity-id>\n', stderr: '' };
  }
  const lines = [`Client Projects (${projects.length}):`];
  for (const p of projects) {
    const done = p.milestones.filter((m) => m.done).length;
    lines.push(
      `  [${p.status}] ${p.id}  ${p.name} — ${p.client} (milestones=${done}/${p.milestones.length}, invoice=${p.invoiceDraftRef})`,
    );
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleProjectsWin(
  business: BusinessService,
  workspaceId: string,
  opportunityId: string,
  actorRole: WorkspaceRole,
  asJson: boolean,
): CliResult {
  try {
    const project = business.confirmWinAndCreateProject(workspaceId, opportunityId, actorRole);
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(project, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Confirmed win and opened project ${project.id}: ${project.name} (${project.client})\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
