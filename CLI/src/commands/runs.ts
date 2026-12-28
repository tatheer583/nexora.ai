import fs from 'node:fs';
import path from 'node:path';
import type { OrchestratorService } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleRunsList(
  orchestrator: OrchestratorService,
  workspaceId: string,
  limitRaw: string | undefined,
  asJson: boolean,
): CliResult {
  let limit = 20;
  if (limitRaw !== undefined) {
    if (!/^[1-9]\d*$/.test(limitRaw.trim())) {
      return { code: 1, stdout: '', stderr: 'Specify a positive integer for --limit.\n' };
    }
    limit = Math.min(100, Number(limitRaw.trim()));
  }
  const runs = orchestrator.listRuns(workspaceId, limit);
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(runs, null, 2) + '\n', stderr: '' };
  }
  if (runs.length === 0) {
    return { code: 0, stdout: 'No workflow or chat runs recorded yet.\n', stderr: '' };
  }
  const lines = [`Recent Runs (${runs.length}):`];
  for (const r of runs) {
    const demo = r.isDemoFixture ? ' [DEMO]' : '';
    lines.push(`  [${r.status}] ${r.id}${demo}  ${r.instruction.slice(0, 72)}`);
  }
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleRunsExport(
  orchestrator: OrchestratorService,
  workspaceId: string,
  runId: string,
  opts: { outPath?: string },
  asJson: boolean,
): CliResult {
  try {
    const markdown = orchestrator.exportRunMarkdown(workspaceId, runId);
    let savedPath: string | null = null;
    if (opts.outPath) {
      const target = path.resolve(opts.outPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, markdown, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      savedPath = target;
    }
    if (asJson) {
      return {
        code: 0,
        stdout: JSON.stringify({ runId, outPath: savedPath, markdown: savedPath ? undefined : markdown }, null, 2) + '\n',
        stderr: '',
      };
    }
    if (savedPath) {
      return { code: 0, stdout: `Exported run ${runId} to ${savedPath}\n`, stderr: '' };
    }
    return { code: 0, stdout: markdown, stderr: '' };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e?.code === 'EEXIST') {
      return { code: 1, stdout: '', stderr: 'Refusing to overwrite an existing file. Choose a new --out path.\n' };
    }
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}

export async function handleRunsCancel(
  orchestrator: OrchestratorService,
  workspaceId: string,
  runId: string,
  asJson: boolean,
): Promise<CliResult> {
  const res = await orchestrator.cancelRun(workspaceId, runId);
  const code = res.requested ? 0 : 1;
  if (asJson) {
    return { code, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
  }
  return code === 0
    ? { code: 0, stdout: `Cancelled run ${runId}: ${res.note}\n`, stderr: '' }
    : { code: 1, stdout: '', stderr: `${res.note}\n` };
}
