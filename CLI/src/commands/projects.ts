import fs from 'node:fs';
import path from 'node:path';
import type { BusinessService, ProjectRecord, WorkspaceRole } from '../../../Desktop/src/main/core-exports';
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

export function handleProjectsUpdate(
  business: BusinessService,
  workspaceId: string,
  projectId: string,
  actorRole: WorkspaceRole,
  opts: { status?: string; addMilestone?: string; due?: string; qaNote?: string },
  asJson: boolean,
): CliResult {
  try {
    const existing = business.listProjects(workspaceId).find((p) => p.id === projectId);
    if (!existing) {
      return { code: 1, stdout: '', stderr: `Project not found: ${projectId}\n` };
    }
    if (!opts.status && !opts.addMilestone && !opts.qaNote) {
      return { code: 1, stdout: '', stderr: 'Specify --status, --add-milestone, or --qa-note.\n' };
    }
    const milestones = opts.addMilestone
      ? [...existing.milestones, { title: opts.addMilestone.trim(), due: opts.due?.trim() || 'TBD', done: false }]
      : undefined;
    const updated = business.updateProject(
      workspaceId,
      projectId,
      {
        status: opts.status ? (opts.status.trim() as ProjectRecord['status']) : undefined,
        milestones,
        qaEvidence: opts.qaNote,
      },
      actorRole,
    );
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(updated, null, 2) + '\n', stderr: '' };
    }
    return {
      code: 0,
      stdout: `Updated project ${updated.id} [${updated.status}] (milestones=${updated.milestones.length})\n`,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}

export function handleProjectsExport(
  business: BusinessService,
  workspaceId: string,
  projectId: string,
  opts: { outPath?: string },
  asJson: boolean,
): CliResult {
  try {
    const exported = business.exportProjectMarkdown(workspaceId, projectId);
    let savedPath: string | null = null;
    if (opts.outPath) {
      const target = path.resolve(opts.outPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, exported.markdown, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      savedPath = target;
    }
    if (asJson) {
      return {
        code: 0,
        stdout: JSON.stringify(
          {
            projectId: exported.projectId,
            name: exported.name,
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
      return { code: 0, stdout: `Exported project brief ${exported.projectId} to ${savedPath}\n`, stderr: '' };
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
