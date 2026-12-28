import {
  ColabIntegrationService,
  type DesktopDatabase,
  type UsageService,
} from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';
import { assertSafeLocalPath, readBoundedLocalFile, writeExclusivePrivateFile } from './pathGuard';

export async function handleColabStatus(
  db: DesktopDatabase,
  usage: UsageService,
  workspaceId: string,
  asJson: boolean,
): Promise<CliResult> {
  const colab = new ColabIntegrationService(db, usage);
  const env = await colab.detectEnvironment(workspaceId);
  const jobs = colab.listJobs(workspaceId);
  const payload = { ...env, recentJobsCount: jobs.length };
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(payload, null, 2) + '\n', stderr: '' };
  }
  const mcpHeld = Boolean(env.lastError && /HOLD/i.test(env.lastError));
  const prereqLabel = (ok: boolean, version?: string, installHint = 'Missing') =>
    ok ? version || 'Ready' : mcpHeld ? 'On HOLD (CLI subprocesses disabled in this build)' : installHint;
  const lines = [
    'Google Colab Heavy-Task Environment:',
    `  Live MCP Bridge:  ${env.mcpConnected ? 'Connected' : mcpHeld ? 'On HOLD (data-only job JSON exchange available)' : 'Not connected (job JSON available)'}`,
    `  uvx (uv):         ${prereqLabel(env.prerequisites.uvx.ok, env.prerequisites.uvx.version, 'Missing (install: pip install uv)')}`,
    `  Python:           ${prereqLabel(env.prerequisites.python.ok, env.prerequisites.python.version)}`,
    `  Git:              ${prereqLabel(env.prerequisites.git.ok, env.prerequisites.git.version)}`,
    `  Default Runtime:  ${env.defaultRuntime.toUpperCase()}`,
    `  Account Label:    ${env.accountEmail || '(not set)'}`,
    `  Recorded Jobs:    ${jobs.length}`,
  ];
  return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
}

export function handleColabExport(
  db: DesktopDatabase,
  usage: UsageService,
  workspaceId: string,
  opts: {
    title?: string;
    objective?: string;
    runtime?: string;
    outPath?: string;
  },
  asJson: boolean,
): CliResult {
  const colab = new ColabIntegrationService(db, usage);
  const rt = opts.runtime === 't4' || opts.runtime === 'l4' ? opts.runtime : 'cpu';
  const title = (opts.title || 'CLI Heavy Colab Task').trim();
  const objective = (opts.objective || 'Run scoped heavy computation in Google Colab without secrets.').trim();
  const pkg = colab.createManualJobPackage({
    workspaceId,
    title,
    objective,
    runtimePreference: rt,
    approvedFields: { sourceReferences: [] },
  });
  let targetPath: string;
  try {
    targetPath = assertSafeLocalPath(opts.outPath || `Nexora-Colab-Job-${pkg.job.jobId}.json`, '--out');
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
  if (!targetPath.toLowerCase().endsWith('.json')) {
    return { code: 1, stdout: '', stderr: 'Choose a new .json file. This export contains data only.\n' };
  }
  try {
    targetPath = writeExclusivePrivateFile(targetPath, pkg.jobJson);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    const msg =
      code === 'EEXIST'
        ? `Target JSON file already exists: ${targetPath}. Choose a new filename.`
        : `Could not write Colab job JSON to ${targetPath}. Check directory permissions.`;
    return { code: 1, stdout: '', stderr: `${msg}\n` };
  }
  colab.recordExport(pkg.job);
  const payload = { exported: true, jobId: pkg.job.jobId, runtime: rt, filePath: targetPath };
  if (asJson) {
    return { code: 0, stdout: JSON.stringify(payload, null, 2) + '\n', stderr: '' };
  }
  return {
    code: 0,
    stdout: `Exported Colab job JSON (${rt.toUpperCase()}) -> ${targetPath} (Job: ${pkg.job.jobId})\n`,
    stderr: '',
  };
}

export function handleColabImport(
  db: DesktopDatabase,
  usage: UsageService,
  workspaceId: string,
  opts: { inPath?: string },
  asJson: boolean,
): CliResult {
  if (!opts.inPath || !opts.inPath.trim()) {
    return { code: 1, stdout: '', stderr: 'Specify a Colab result JSON file with --in <file.json>.\n' };
  }
  let sourcePath: string;
  let raw: string;
  try {
    sourcePath = assertSafeLocalPath(opts.inPath, '--in');
    if (!sourcePath.toLowerCase().endsWith('.json')) {
      return { code: 1, stdout: '', stderr: 'Colab result import accepts local .json files only.\n' };
    }
    raw = readBoundedLocalFile(sourcePath, 2 * 1024 * 1024, '--in');
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }

  const colab = new ColabIntegrationService(db, usage);
  const res = colab.importJobResult(workspaceId, raw);
  if (asJson) {
    return { code: res.accepted ? 0 : 1, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
  }
  if (!res.accepted) {
    return { code: 1, stdout: '', stderr: `${res.reason}\n` };
  }
  return {
    code: 0,
    stdout: `Imported Colab result ${res.jobId} (runtime=${res.runtimeMinutes ?? 0} min, staged for review — forged approvals stripped).\n`,
    stderr: '',
  };
}
