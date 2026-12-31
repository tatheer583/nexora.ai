import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sanitizeSecretStrings } from '../secrets';
import { check, digest, hash, identifier, numberIn, only, safeText, TeamError } from './plan';
import type { Actor, CodingJobView, ProjectGrantView } from '../../shared/team';
import type { TeamStore } from './store';

/**
 * Supervised workspace-write coding worker.
 * Kept strictly separate from read-only chat adapters and disabled by default.
 * Requires an explicit owner-approved per-project grant, isolated git worktree,
 * canonical path + symlink allowlist checks, allowlisted check executables (shell:false),
 * stripped environment, independent QA, and a versioned human merge gate.
 */
export interface AllowlistedCheck {
  id: string;
  label: string;
  command: 'node';
  args: string[];
}

export interface ProjectGrantInput {
  projectId: string;
  repoRoot: string;
  baseBranch: string;
  baseSha: string;
  allowedPaths: string[];
  forbiddenPaths: string[];
  allowedChecks: AllowlistedCheck[];
  maxDurationMs?: number;
  maxOutputBytes?: number;
  expiresInMs?: number;
}

export interface ProjectGrant {
  id: string;
  workspace: string;
  projectId: string;
  repoRoot: string;
  baseBranch: string;
  baseSha: string;
  allowedPaths: string[];
  forbiddenPaths: string[];
  allowedChecks: AllowlistedCheck[];
  maxDurationMs: number;
  maxOutputBytes: number;
  allowNetwork: false;
  issuedBy: string;
  issuedAt: number;
  expiresAt: number;
  state: 'active' | 'revoked' | 'expired';
  digest: string;
}

export interface CodingEdit {
  relativePath: string;
  content: string;
}

export interface CheckRunResult {
  id: string;
  label: string;
  ok: boolean;
  exitCode: number;
  durationMs: number;
  output: string;
  truncated: boolean;
}

export interface CodingQaReport {
  revision: number;
  headSha: string;
  diffDigest: string;
  status: 'passed' | 'changes_requested';
  checkedAt: number;
  findings: string[];
  checks: CheckRunResult[];
  digest: string;
}

export interface MergeGate {
  id: string;
  revision: number;
  branch: string;
  baseSha: string;
  headSha: string;
  diffDigest: string;
  qaDigest: string;
  grantDigest: string;
  expiresAt: number;
  state: 'pending' | 'approved' | 'rejected' | 'invalidated' | 'expired';
  decidedBy: string | null;
  decidedAt: number | null;
  digest: string;
}

export interface CodingJob {
  id: string;
  workspace: string;
  grantId: string;
  projectId: string;
  employeeId: string;
  title: string;
  branch: string;
  worktreePath: string;
  baseSha: string;
  headSha: string | null;
  revision: number;
  status: 'queued' | 'running' | 'qa_failed' | 'awaiting_merge_approval' | 'approved' | 'rejected' | 'blocked' | 'cancelled';
  reason: string;
  changedFiles: string[];
  diff: string;
  diffDigest: string;
  previewHtml: string | null;
  checks: CheckRunResult[];
  qaReports: CodingQaReport[];
  mergeGates: MergeGate[];
  createdAt: number;
  updatedAt: number;
}

const PROTECTED_PATTERNS = [
  /(?:^|\/)(?:\.git|\.github|\.nexora-night|\.ssh|\.npmrc|\.gitconfig|\.gitattributes|\.gitmodules)(?:\/|$)/i,
  /(?:^|\/)\.env(?:\.|\/|$)/i,
  /(?:^|\/)(?:constraints|policy|grant|permissions|secrets|credentials)\.(?:json|ya?ml|toml|ts|js|mjs|cjs)$/i,
  /\.(?:pem|key|p12|pfx|db|sqlite)$/i,
];

function minimalEnv(): NodeJS.ProcessEnv {
  const keep = /^(path|systemroot|systemdrive|windir|comspec|pathext|os|temp|tmp|tmpdir|lang|home|userprofile)$/i;
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (keep.test(k) && v !== undefined) out[k] = v;
  }
  out.NO_COLOR = '1';
  out.GIT_TERMINAL_PROMPT = '0';
  return out;
}

function normalizeRel(raw: string): string {
  check(typeof raw === 'string' && raw.trim().length > 0 && raw.length <= 240, 'Invalid relative file path.');
  check(!path.isAbsolute(raw) && !/^[A-Za-z]:/.test(raw) && !raw.includes('\0'), 'Relative path required.');
  const norm = raw.replaceAll('\\', '/').replace(/^\.\//, '');
  check(!norm.split('/').some(seg => !seg || seg === '.' || seg === '..' || /[ .]$|[\x00-\x1f:*?"<>|]/.test(seg)),
    'Path traversal is not permitted.');
  return norm;
}

function matchesPrefix(rel: string, prefixes: string[]): boolean {
  return prefixes.some((p) => {
    const clean = p.replaceAll('\\', '/').replace(/\/+$/, '');
    return rel === clean || rel.startsWith(clean + '/');
  });
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    env: minimalEnv(),
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 2 * 1024 * 1024,
  }).trim();
}

/**
 * Validates that a project repository root exists, is a real git checkout,
 * is NOT the user's home directory, and matches the expected base SHA.
 * Blocks before any worker invocation (Paperclip #9313).
 */
export function validateRepoRoot(repoRoot: string, expectedBaseSha?: string): { realRoot: string; headSha: string; branch: string } {
  check(typeof repoRoot === 'string' && repoRoot.trim().length > 0, 'Project repository path is required.');
  check(fs.existsSync(repoRoot), 'Project checkout is missing. Configure an existing git repository before starting.');
  const stat = fs.lstatSync(repoRoot);
  check(!stat.isSymbolicLink() && stat.isDirectory(), 'Project checkout must be a direct directory, not a symbolic link.');
  const realRoot = fs.realpathSync(repoRoot);
  const home = fs.realpathSync(os.homedir());
  check(realRoot.toLowerCase() !== home.toLowerCase(), 'Refusing to run a coding worker in the user home directory.');
  const entries = fs.readdirSync(realRoot);
  check(entries.length > 0, 'Project checkout is empty. Initialize or clone the repository first.');
  let gitRoot = '';
  let headSha = '';
  let branch = '';
  try {
    gitRoot = fs.realpathSync(runGit(realRoot, ['rev-parse', '--show-toplevel']));
    headSha = runGit(realRoot, ['rev-parse', 'HEAD']);
    branch = runGit(realRoot, ['branch', '--show-current']);
  } catch {
    throw new TeamError('Project directory is not a valid git repository with an initial commit.');
  }
  check(
    gitRoot.toLowerCase() === realRoot.toLowerCase() && fs.existsSync(path.join(realRoot, '.git')),
    'Project directory is not a valid git repository root. Point repoRoot to the repository root.',
  );
  if (expectedBaseSha) {
    check(headSha === expectedBaseSha, `Base commit mismatch (found ${headSha.slice(0, 10)}, expected ${expectedBaseSha.slice(0, 10)}).`);
  }
  return { realRoot, headSha, branch };
}

/**
 * Canonical path & symlink check ensuring an edit stays strictly inside the isolated
 * worktree, inside allowedPaths, outside forbiddenPaths, and cannot touch constraints/secrets.
 */
export function resolveScopedFile(
  worktreeRoot: string,
  relativePath: string,
  allowedPaths: string[],
  forbiddenPaths: string[],
): { rel: string; fullPath: string } {
  const rel = normalizeRel(relativePath);
  check(!PROTECTED_PATTERNS.some((re) => re.test(rel)), `Protected path cannot be edited by worker: ${rel}`);
  check(matchesPrefix(rel, allowedPaths), `Path "${rel}" is outside the grant allowedPaths.`);
  check(!matchesPrefix(rel.toLowerCase(), forbiddenPaths.map(p => p.toLowerCase())), `Path "${rel}" is blocked by grant forbiddenPaths.`);

  const realRoot = fs.realpathSync(worktreeRoot);
  const fullPath = path.resolve(realRoot, rel);
  check(
    fullPath.toLowerCase().startsWith(realRoot.toLowerCase() + path.sep),
    'Resolved target escapes isolated worktree.',
  );

  // Verify no existing path segment or target is a symbolic link
  const segments = rel.split('/');
  let cur = realRoot;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    const st = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (st) {
      check(!st.isSymbolicLink(), `Symbolic link denied inside worktree: ${rel}`);
      check(st.isDirectory() || (st.isFile() && st.nlink === 1), 'Check for shared or non-regular files.');
    }
  }
  return { rel, fullPath };
}

function validateCheckDef(def: AllowlistedCheck): AllowlistedCheck {
  only(def, ['id', 'label', 'command', 'args']);
  check(def.command === 'node', 'Only allowlisted node verification commands are permitted.');
  check(Array.isArray(def.args) && def.args.length > 0 && def.args.length <= 12, 'Invalid check arguments.');
  const args = def.args.map((a) => {
    check(typeof a === 'string' && a.length > 0 && a.length <= 180, 'Invalid check argument.');
    check(!/[\r\n\0;|&`><$]/.test(a), 'Shell metacharacters are forbidden in check arguments.');
    check(!/^(?:-(?:e|p)|--(?:eval|print)(?:=|$))/.test(a), 'Inline code evaluation flags are forbidden.');
    check(sanitizeSecretStrings(a) === a, 'Secrets are forbidden in command arguments.');
    return a;
  });
  const files = args[0] === '--test' ? args.slice(1) : args;
  check(files.length > 0 && (files.length === 1 || args[0] === '--test'), 'Name the Node check file.');
  for (const file of files) {
    check(!file.startsWith('-') && /^[a-zA-Z0-9_./-]+\.[cm]?js$/i.test(file)
      && normalizeRel(file) === file, 'Only explicit project JavaScript checks are supported.');
  }
  return {
    id: identifier(def.id),
    label: safeText(def.label, 80, 'check label'),
    command: 'node',
    args,
  };
}

export function createProjectGrant(
  workspace: string,
  issuedBy: string,
  input: ProjectGrantInput,
  now = Date.now(),
): ProjectGrant {
  check(issuedBy === 'local-owner', 'Only the local owner can approve a project coding grant.');
  const projectId = identifier(input.projectId);
  check(typeof input.baseSha === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(input.baseSha), 'Provide the full base commit.');
  const { realRoot, headSha, branch } = validateRepoRoot(input.repoRoot, input.baseSha);
  const baseBranch = safeText(input.baseBranch, 120, 'base branch');
  check(/^[a-zA-Z0-9._/-]+$/.test(baseBranch), 'Invalid base branch name.');
  check(branch === baseBranch, 'Project branch changed. Review the active base branch.');
  check(Array.isArray(input.allowedPaths) && input.allowedPaths.length > 0 && input.allowedPaths.length <= 24, 'Specify 1 to 24 allowed paths.');
  const allowedPaths = input.allowedPaths.map(normalizeRel);
  const forbiddenPaths = (input.forbiddenPaths ?? []).map(normalizeRel);
  check(Array.isArray(input.allowedChecks) && input.allowedChecks.length > 0 && input.allowedChecks.length <= 8, 'Specify 1 to 8 allowlisted checks.');
  const allowedChecks = input.allowedChecks.map(validateCheckDef);
  for (const def of allowedChecks) {
    for (const file of def.args.filter(a => a !== '--test')) {
      check(!matchesPrefix(file.toLowerCase(), allowedPaths.map(p => p.toLowerCase())) ||
        matchesPrefix(file.toLowerCase(), forbiddenPaths.map(p => p.toLowerCase())),
        'The worker may not edit its checks. Exclude the test files from writable paths.');
      const { fullPath } = resolveScopedFile(realRoot, file, [file], []);
      check(fs.statSync(fullPath, {throwIfNoEntry:false})?.isFile(), 'Choose an existing check file.');
      runGit(realRoot, ['ls-files', '--error-unmatch', '--', file]);
    }
  }
  const maxDurationMs = numberIn(input.maxDurationMs ?? 30_000, 1000, 180_000);
  const maxOutputBytes = numberIn(input.maxOutputBytes ?? 65_536, 1024, 524_288);
  const expiresInMs = numberIn(input.expiresInMs ?? 3_600_000, 60_000, 28_800_000);

  const id = randomUUID();
  const base = {
    id,
    workspace,
    projectId,
    repoRoot: realRoot,
    baseBranch,
    baseSha: headSha,
    allowedPaths,
    forbiddenPaths,
    allowedChecks,
    maxDurationMs,
    maxOutputBytes,
    allowNetwork: false as const,
    issuedBy,
    issuedAt: now,
    expiresAt: now + expiresInMs,
    state: 'active' as const,
  };
  const grantDigest = digest(['project-grant-v1', base]);
  return { ...base, digest: grantDigest };
}

export async function runAllowlistedCheck(
  worktreeRoot: string,
  checkDef: AllowlistedCheck,
  maxDurationMs: number,
  maxOutputBytes: number,
  signal?: AbortSignal,
): Promise<CheckRunResult> {
  const valid = validateCheckDef(checkDef);
  for (const file of valid.args.filter(a => a !== '--test')) {
    const { fullPath } = resolveScopedFile(worktreeRoot, file, [file], []);
    check(fs.statSync(fullPath, {throwIfNoEntry:false})?.isFile(), 'Missing review check file.');
  }
  check(!process.versions.electron, 'Run supervised checks with the standalone Node worker.');
  check(!signal?.aborted, 'Check cancelled before launch.');
  // Trusted local fixtures only. Node permissions reduce inherited access, but
  // do not isolate hostile code or enforce an OS network policy.
  const nodeArgs = ['--permission', '--allow-fs-read=' + fs.realpathSync(worktreeRoot)];
  if (valid.args[0] === '--test') nodeArgs.push('--experimental-test-isolation=none');
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...nodeArgs, ...valid.args], {
      cwd: worktreeRoot,
      env: minimalEnv(),
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let truncated = false;
    let finished = false;
    const append = (chunk: Buffer | string) => {
      if (truncated) return;
      const str = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      if (output.length + str.length > maxOutputBytes) {
        output += str.slice(0, Math.max(0, maxOutputBytes - output.length));
        truncated = true;
      } else {
        output += str;
      }
    };
    const kill = () => {
      if (!finished) {
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
      }
    };
    const timer = setTimeout(kill, maxDurationMs);
    if (signal) {
      if (signal.aborted) kill();
      else signal.addEventListener('abort', kill, { once: true });
    }
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.on('error', () => {
      finished = true;
      clearTimeout(timer);
      resolve({
        id: valid.id,
        label: valid.label,
        ok: false,
        exitCode: 1,
        durationMs: Date.now() - started,
        output: 'Failed to launch allowlisted check process.',
        truncated: false,
      });
    });
    child.on('close', (code) => {
      finished = true;
      clearTimeout(timer);
      resolve({
        id: valid.id,
        label: valid.label,
        ok: code === 0,
        exitCode: code ?? 1,
        durationMs: Date.now() - started,
        output: sanitizeSecretStrings(output),
        truncated,
      });
    });
  });
}

function assertGrant(grant: ProjectGrant, job?: CodingJob) {
  const { digest: approved, ...base } = grant;
  check(digest(['project-grant-v1', base]) === approved, 'Project grant changed after approval.');
  if (job) {
    check(grant.workspace === job.workspace && grant.projectId === job.projectId &&
      grant.id === job.grantId && grant.baseSha === job.baseSha, 'Project grant does not match this job.');
  }
}

function assertWorkerTree(dir: string, branch: string, repo?: string) {
  check(fs.existsSync(dir) && !fs.lstatSync(dir).isSymbolicLink(), 'Isolated worktree is missing.');
  const root = fs.realpathSync(dir);
  const id = /^wt-([a-f0-9]{8})$/.exec(path.basename(root))?.[1];
  check(id && branch === 'nexora/worker-' + id && fs.lstatSync(path.join(root, '.git')).isFile() &&
    runGit(root, ['branch', '--show-current']) === branch, 'Expected the isolated worker branch.');
  if (repo) {
    const common = (cwd:string) => fs.realpathSync(runGit(cwd, ['rev-parse','--path-format=absolute','--git-common-dir']));
    check(common(repo) === common(root) && fs.realpathSync(repo) !== root, 'Worktree belongs to another repository.');
  }
  check(!runGit(root, ['status', '--porcelain', '--untracked-files=all']), 'Worktree changed. Run fresh QA.');
}

function checkedDiff(dir: string, base: string, head: string) {
  const diff = runGit(dir, ['diff','--no-ext-diff','--no-textconv',base + '..' + head]);
  check(diff.length > 0 && sanitizeSecretStrings(diff) === diff, 'Cannot review an empty or sensitive diff.');
  return diff;
}

function assertReviewedTree(job: CodingJob, grant?: ProjectGrant) {
  if (grant) {
    assertGrant(grant, job);
    const base = validateRepoRoot(grant.repoRoot, grant.baseSha);
    check(base.branch === grant.baseBranch, 'Base branch changed after approval.');
  }
  assertWorkerTree(job.worktreePath, job.branch, grant?.repoRoot);
  check(job.headSha && runGit(job.worktreePath, ['rev-parse','HEAD']) === job.headSha, 'Worktree HEAD changed after QA.');
  const diff = checkedDiff(job.worktreePath, job.baseSha, job.headSha);
  check(diff === job.diff && hash(diff) === job.diffDigest, 'Review diff changed. Run fresh QA.');
}

function makeMergeGate(job: CodingJob, qa: CodingQaReport, grant: ProjectGrant, now: number): MergeGate {
  const id = randomUUID();
  const expiresAt = Math.min(now + 1_800_000, grant.expiresAt);
  const gateDigest = digest([
    'merge-gate-v1',
    job.workspace,
    job.id,
    job.revision,
    job.branch,
    job.baseSha,
    job.headSha,
    job.diffDigest,
    qa.digest,
    grant.digest,
    expiresAt,
  ]);
  return {
    id,
    revision: job.revision,
    branch: job.branch,
    baseSha: job.baseSha,
    headSha: job.headSha!,
    diffDigest: job.diffDigest,
    qaDigest: qa.digest,
    grantDigest: grant.digest,
    expiresAt,
    state: 'pending',
    decidedBy: null,
    decidedAt: null,
    digest: gateDigest,
  };
}

/**
 * Starts a supervised coding job in a fresh isolated git worktree + branch,
 * applies scoped edits, commits locally on the worker branch, runs allowlisted
 * checks, and returns a CodingJob ready for independent QA.
 */
export async function runSupervisedCodingJob(params: {
  grant: ProjectGrant;
  employeeId: string;
  title: string;
  worktreeParentDir: string;
  edits: CodingEdit[];
  previewFile?: string;
  now?: number;
  signal?: AbortSignal;
}): Promise<CodingJob> {
  const { grant, edits } = params;
  const now = params.now ?? Date.now();
  check(grant.state === 'active' && grant.expiresAt > now, 'Project coding grant is expired or revoked.');
  assertGrant(grant);
  const { realRoot, headSha: currentBase, branch: baseBranch } = validateRepoRoot(grant.repoRoot, grant.baseSha);
  check(baseBranch === grant.baseBranch, 'Base branch changed since grant approval.');
  check(!params.signal?.aborted, 'Coding task cancelled.');
  identifier(params.employeeId);
  safeText(params.title, 100, 'commit title');
  check(Array.isArray(edits) && edits.length > 0 && edits.length <= 20, 'Supply 1 to 20 scoped file edits.');

  const jobId = randomUUID();
  const shortId = jobId.slice(0, 8);
  const branch = `nexora/worker-${shortId}`;
  const parentReal = fs.realpathSync(params.worktreeParentDir);
  check(parentReal !== realRoot && !parentReal.toLowerCase().startsWith(realRoot.toLowerCase() + path.sep),
    'Worktree parent directory must be separate from original checkout.');
  const worktreePath = path.join(parentReal, `wt-${shortId}`);

  // Create isolated git worktree branched from exact baseSha
  runGit(realRoot, ['worktree', 'add', '-b', branch, worktreePath, currentBase]);
  const worktreeReal = fs.realpathSync(worktreePath);
  check(worktreeReal.toLowerCase() !== realRoot.toLowerCase(), 'Isolated worktree root must differ from original checkout.');
  check(runGit(worktreeReal, ['rev-parse', 'HEAD']) === currentBase, 'Worktree HEAD does not match grant baseSha.');

  // Apply scoped edits with path & symlink enforcement
  const changedFiles: string[] = [];
  for (const edit of edits) {
    check(typeof edit.content === 'string' && edit.content.length <= 512_000, 'Edit content exceeds size cap.');
    check(sanitizeSecretStrings(edit.content) === edit.content, 'Refusing to write credential-like text into repository.');
    const { rel, fullPath } = resolveScopedFile(worktreeReal, edit.relativePath, grant.allowedPaths, grant.forbiddenPaths);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, edit.content, 'utf8');
    changedFiles.push(rel);
  }

  // Commit locally on the isolated worker branch (never touches original checkout or base branch)
  runGit(worktreeReal, ['add', '--', ...changedFiles]);
  runGit(worktreeReal, [
    '-c', 'user.name=Nexora Supervised Worker',
    '-c', 'user.email=worker@nexora.local',
    'commit', '--no-gpg-sign', '-m', safeText(params.title, 100, 'commit title'),
  ]);
  const headSha = runGit(worktreeReal, ['rev-parse', 'HEAD']);
  const diff = checkedDiff(worktreeReal, currentBase, headSha);
  const diffDigest = hash(diff);

  // Run allowlisted verification checks
  const checks: CheckRunResult[] = [];
  for (const checkDef of grant.allowedChecks) {
    checks.push(await runAllowlistedCheck(worktreeReal, checkDef, grant.maxDurationMs, grant.maxOutputBytes, params.signal));
  }

  let previewHtml: string | null = null;
  if (params.previewFile) {
    const { fullPath } = resolveScopedFile(worktreeReal, params.previewFile, grant.allowedPaths, grant.forbiddenPaths);
    if (fs.existsSync(fullPath)) {
      previewHtml = fs.readFileSync(fullPath, 'utf8').slice(0, 120_000);
    }
  }

  const allPassed = checks.every((c) => c.ok);
  return {
    id: jobId,
    workspace: grant.workspace,
    grantId: grant.id,
    projectId: grant.projectId,
    employeeId: identifier(params.employeeId),
    title: safeText(params.title, 120, 'job title'),
    branch,
    worktreePath: worktreeReal,
    baseSha: currentBase,
    headSha,
    revision: 1,
    status: allPassed ? 'running' : 'qa_failed',
    reason: allPassed ? 'Worker checks passed; awaiting independent QA.' : 'One or more allowlisted checks failed; awaiting QA fix.',
    changedFiles: Array.from(new Set(changedFiles)),
    diff,
    diffDigest,
    previewHtml,
    checks,
    qaReports: [],
    mergeGates: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Independent QA verification on the worker's isolated worktree.
 * Re-verifies changed paths against the grant, re-runs all allowlisted checks,
 * and either requests changes or creates a fresh versioned human merge gate.
 */
export async function runCodingQa(
  job: CodingJob,
  grant: ProjectGrant,
  options?: { now?: number; extraFindings?: string[] },
): Promise<CodingJob> {
  const now = options?.now ?? Date.now();
  check(grant.state === 'active' && grant.expiresAt > now, 'Project coding grant is expired or revoked.');
  assertReviewedTree(job, grant);
  const headSha = job.headSha!;
  for (const gate of job.mergeGates) {
    if (gate.state === 'pending' || gate.state === 'approved') gate.state = 'invalidated';
  }
  const gitChanged = runGit(job.worktreePath, ['diff', '--name-only', `${job.baseSha}..${headSha}`])
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const findings: string[] = [...(options?.extraFindings ?? [])];
  for (const rel of gitChanged) {
    try {
      resolveScopedFile(job.worktreePath, rel, grant.allowedPaths, grant.forbiddenPaths);
    } catch (e) {
      findings.push(e instanceof Error ? e.message : `Forbidden file changed: ${rel}`);
    }
  }

  const checks: CheckRunResult[] = [];
  for (const checkDef of grant.allowedChecks) {
    const res = await runAllowlistedCheck(job.worktreePath, checkDef, grant.maxDurationMs, grant.maxOutputBytes);
    checks.push(res);
    if (!res.ok) findings.push(`Check failed: ${res.label} (exit ${res.exitCode})`);
  }

  const diff = checkedDiff(job.worktreePath, job.baseSha, headSha);
  const diffDigest = hash(diff);
  assertReviewedTree(job, grant);
  const finished = options?.now ?? Date.now();
  check(grant.expiresAt > finished, 'Grant expired during QA.');
  const status: CodingQaReport['status'] = findings.length === 0 ? 'passed' : 'changes_requested';
  const reportBody = {
    revision: job.revision,
    headSha,
    diffDigest,
    status,
    checkedAt: finished,
    findings,
    checks,
  };
  const qa: CodingQaReport = { ...reportBody, digest: digest(['coding-qa-v1', reportBody]) };
  job.qaReports = [qa, ...job.qaReports];
  job.updatedAt = finished;

  if (status === 'passed') {
    const gate = makeMergeGate(job, qa, grant, finished);
    job.mergeGates = [gate, ...job.mergeGates];
    job.status = 'awaiting_merge_approval';
    job.reason = `Independent QA passed for rev ${job.revision}. Human merge approval required.`;
  } else {
    job.status = 'qa_failed';
    job.reason = `QA requested changes (${findings.length}): ${findings[0]}`;
  }
  return job;
}

/**
 * Worker responds to QA findings by committing a scoped fix in the same isolated branch.
 * Any new commit invalidates prior merge approvals (binding approval to exact headSha + diffDigest).
 */
export async function applyQaFix(params: {
  job: CodingJob;
  grant: ProjectGrant;
  edits: CodingEdit[];
  commitMessage: string;
  previewFile?: string;
  now?: number;
}): Promise<CodingJob> {
  const { job, grant, edits } = params;
  const now = params.now ?? Date.now();
  check(grant.state === 'active' && grant.expiresAt > now, 'Project coding grant is expired or revoked.');
  assertReviewedTree(job, grant);
  safeText(params.commitMessage, 100, 'fix commit');
  check(Array.isArray(edits) && edits.length > 0 && edits.length <= 20, 'Supply 1 to 20 scoped file edits.');

  const touched: string[] = [];
  for (const edit of edits) {
    check(typeof edit.content === 'string' && edit.content.length <= 512_000, 'Edit content exceeds size cap.');
    check(sanitizeSecretStrings(edit.content) === edit.content, 'Refusing to write credential-like text.');
    const { rel, fullPath } = resolveScopedFile(job.worktreePath, edit.relativePath, grant.allowedPaths, grant.forbiddenPaths);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, edit.content, 'utf8');
    touched.push(rel);
  }

  runGit(job.worktreePath, ['add', '--', ...touched]);
  runGit(job.worktreePath, [
    '-c', 'user.name=Nexora Supervised Worker',
    '-c', 'user.email=worker@nexora.local',
    'commit', '--no-gpg-sign', '-m', safeText(params.commitMessage, 100, 'fix commit'),
  ]);

  const headSha = runGit(job.worktreePath, ['rev-parse', 'HEAD']);
  const diff = checkedDiff(job.worktreePath, job.baseSha, headSha);
  const diffDigest = hash(diff);

  // Invalidate every prior pending or approved merge gate because the diff changed!
  for (const gate of job.mergeGates) {
    if (gate.state === 'pending' || gate.state === 'approved') {
      gate.state = 'invalidated';
    }
  }

  const checks: CheckRunResult[] = [];
  for (const checkDef of grant.allowedChecks) {
    checks.push(await runAllowlistedCheck(job.worktreePath, checkDef, grant.maxDurationMs, grant.maxOutputBytes));
  }

  if (params.previewFile) {
    const { fullPath } = resolveScopedFile(job.worktreePath, params.previewFile, grant.allowedPaths, grant.forbiddenPaths);
    if (fs.existsSync(fullPath)) job.previewHtml = fs.readFileSync(fullPath, 'utf8').slice(0, 120_000);
  }

  job.revision += 1;
  job.headSha = headSha;
  job.diff = diff;
  job.diffDigest = diffDigest;
  job.changedFiles = Array.from(new Set([...job.changedFiles, ...touched]));
  job.checks = checks;
  job.status = checks.every((c) => c.ok) ? 'running' : 'qa_failed';
  job.reason = `Applied QA fix (rev ${job.revision}); fresh QA verification required.`;
  job.updatedAt = now;
  return job;
}

/**
 * Owner-only human merge decision bound to exact gate ID, revision, headSha, diffDigest, and expiry.
 * Never merges automatically; records audited owner decision.
 */
export function decideCodingMerge(params: {
  job: CodingJob;
  grant?: ProjectGrant;
  actorId: string;
  actorRole: string;
  gateId: string;
  revision: number;
  digest: string;
  accept: boolean;
  now?: number;
}): CodingJob {
  const now = params.now ?? Date.now();
  check(params.actorRole === 'owner', 'Only a workspace owner can approve or reject a merge.');
  check(typeof params.accept === 'boolean', 'Expected a boolean merge choice.');
  const gate = params.job.mergeGates.find((g) => g.id === params.gateId);
  check(gate, 'Merge decision request not found.');
  check(gate.state === 'pending', `Merge gate is no longer pending (${gate.state}).`);
  if (gate.expiresAt <= now) {
    gate.state = 'expired';
    throw new TeamError('Merge decision expired. Run fresh QA to issue a new gate.');
  }
  check(gate.revision === params.revision && gate.digest === params.digest, 'Merge revision or digest mismatch.');
  check(gate.headSha === params.job.headSha && gate.diffDigest === params.job.diffDigest, 'Diff changed after QA; re-verify before merging.');

  if (params.accept) {
    const job = params.job;
    const qa = job.qaReports[0];
    check(job.status === 'awaiting_merge_approval' && gate.revision === job.revision &&
      gate.branch === job.branch && gate.baseSha === job.baseSha &&
      qa?.status === 'passed' && qa.revision === gate.revision && qa.headSha === gate.headSha &&
      qa.diffDigest === gate.diffDigest && qa.digest === gate.qaDigest, 'Fresh QA is required before approval.');
    const {digest: qaDigest, ...body} = qa;
    check(digest(['coding-qa-v1', body]) === qaDigest &&
      digest(['merge-gate-v1',job.workspace,job.id,job.revision,job.branch,job.baseSha,job.headSha,
        job.diffDigest,qaDigest,gate.grantDigest,gate.expiresAt]) === gate.digest, 'Stored merge evidence changed.');
    if (params.grant) {
      check(params.grant.state === 'active' && params.grant.expiresAt > now && params.grant.digest === gate.grantDigest,
        'The project grant expired, changed or was revoked.');
    }
    assertReviewedTree(job, params.grant);
  }
  gate.state = params.accept ? 'approved' : 'rejected';
  gate.decidedBy = params.actorId;
  gate.decidedAt = now;
  params.job.status = params.accept ? 'approved' : 'rejected';
  params.job.reason = params.accept
    ? `Owner approved branch ${params.job.branch} (${gate.headSha.slice(0, 10)}) for manual merge.`
    : `Owner rejected branch ${params.job.branch}.`;
  params.job.updatedAt = now;
  return params.job;
}

export function cleanupCodingWorktree(repoRoot: string, worktreePath: string): void {
  if (!fs.existsSync(worktreePath)) return;
  const branch = runGit(worktreePath, ['branch', '--show-current']);
  assertWorkerTree(worktreePath, branch, repoRoot);
  check(!runGit(worktreePath, ['status','--porcelain','--ignored','--untracked-files=all']),
    'Preserve unreviewed files before cleanup.');
  // Let Git refuse a dirty or unregistered checkout. Never recursively remove
  // an arbitrary directory on an ambiguous cleanup failure.
  runGit(repoRoot, ['worktree', 'remove', '--', fs.realpathSync(worktreePath)]);
}

export function listStoredProjectGrants(s: TeamStore): ProjectGrant[] {
  const now = s.clock();
  return s
    .query('SELECT body FROM team_project_grants WHERE workspace=? ORDER BY rowid DESC LIMIT 60', s.workspace)
    .map((r) => {
      const g = JSON.parse(String(r.body)) as ProjectGrant;
      if (g.state === 'active' && g.expiresAt <= now) g.state = 'expired';
      return g;
    });
}

export function saveStoredProjectGrant(s: TeamStore, actor: Actor, input: ProjectGrantInput): ProjectGrant {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local owner can create a project coding grant.');
  check(s.config().policy.enabled, 'Enable independent work in this company first.');
  const grant = createProjectGrant(s.workspace, actor.id, input, s.clock());
  s.run(
    'INSERT INTO team_project_grants VALUES(?,?,?,?,?,?,?)',
    s.workspace, grant.id, grant.projectId, grant.state, grant.expiresAt, grant.digest, JSON.stringify(grant),
  );
  s.event(actor.id, 'coding_grant_created', `Project grant ${grant.projectId} (${grant.allowedPaths.join(', ')})`);
  return grant;
}

export function revokeStoredProjectGrant(s: TeamStore, actor: Actor, grantId: string): ProjectGrant {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local owner can revoke a project coding grant.');
  const [row] = s.query('SELECT body FROM team_project_grants WHERE workspace=? AND id=?', s.workspace, identifier(grantId));
  check(row, 'Project grant not found.');
  const grant = JSON.parse(String(row.body)) as ProjectGrant;
  grant.state = 'revoked';
  s.run('UPDATE team_project_grants SET state=?, body=? WHERE workspace=? AND id=?', grant.state, JSON.stringify(grant), s.workspace, grant.id);
  for (const pending of s.query("SELECT body FROM team_coding_jobs WHERE workspace=? AND grant_id=? AND status IN ('awaiting_merge_approval','approved')", s.workspace, grant.id)) {
    const job = JSON.parse(String(pending.body)) as CodingJob;
    for (const gate of job.mergeGates) {
      if (gate.state === 'pending' || gate.state === 'approved') gate.state = 'invalidated';
    }
    job.status = 'blocked';
    job.reason = 'Project grant revoked. A new grant and QA review are required.';
    job.updatedAt = s.clock();
    saveStoredCodingJob(s, job);
  }
  s.event(actor.id, 'coding_grant_revoked', `Revoked project grant ${grant.projectId}`);
  return grant;
}

export function listStoredCodingJobs(s: TeamStore): CodingJob[] {
  return s
    .query('SELECT body FROM team_coding_jobs WHERE workspace=? ORDER BY updated DESC LIMIT 60', s.workspace)
    .map((r) => JSON.parse(String(r.body)) as CodingJob);
}

export function saveStoredCodingJob(s: TeamStore, job: CodingJob): void {
  check(job.workspace === s.workspace, 'Coding job workspace mismatch.');
  s.run(
    `INSERT INTO team_coding_jobs(workspace, id, grant_id, status, head_sha, diff_digest, updated, body)
     VALUES(?,?,?,?,?,?,?,?)
     ON CONFLICT(workspace, id) DO UPDATE SET
       status=excluded.status, head_sha=excluded.head_sha, diff_digest=excluded.diff_digest,
       updated=excluded.updated, body=excluded.body`,
    s.workspace, job.id, job.grantId, job.status, job.headSha, job.diffDigest, job.updatedAt, JSON.stringify(job),
  );
}

export function decideStoredCodingMerge(
  s: TeamStore,
  actor: Actor,
  params: { jobId: string; gateId: string; revision: number; digest: string; accept: boolean },
): CodingJob {
  check(actor.role === 'owner', 'Only a workspace owner can decide a coding merge gate.');
  const [row] = s.query('SELECT body FROM team_coding_jobs WHERE workspace=? AND id=?', s.workspace, identifier(params.jobId));
  check(row, 'Coding job not found.');
  const job = JSON.parse(String(row.body)) as CodingJob;
  let grant: ProjectGrant | undefined;
  if (params.accept === true) {
    const [record] = s.query('SELECT body, state, expires_at, digest FROM team_project_grants WHERE workspace=? AND id=?',s.workspace,job.grantId);
    check(record && record.state === 'active' && Number(record.expires_at) > s.clock(), 'Project grant expired or revoked.');
    grant = JSON.parse(String(record.body)) as ProjectGrant;
    check(record.digest === grant.digest, 'Stored grant identity changed.');
  }
  const updated = decideCodingMerge({
    job, grant,
    actorId: actor.id,
    actorRole: actor.role,
    gateId: identifier(params.gateId),
    revision: params.revision,
    digest: params.digest,
    accept: params.accept,
    now: s.clock(),
  });
  saveStoredCodingJob(s, updated);
  s.event(actor.id, params.accept ? 'coding_merge_approved' : 'coding_merge_rejected', `Merge gate rev ${params.revision} for ${job.branch}`);
  return updated;
}

/** Project status is shared. Filesystem paths and test output stay on the host. */
export function grantView(grant: ProjectGrant, actor: Actor): ProjectGrantView {
  if (actor.id === 'local-owner' && actor.role === 'owner') return grant;
  const { id, projectId, baseBranch, baseSha, issuedAt, expiresAt, state, digest } = grant;
  return { id, projectId, baseBranch, baseSha, issuedAt, expiresAt, state, digest,
    repoRoot:'', allowedPaths:[], forbiddenPaths:[], allowedChecks:[] };
}

export function codingJobView(job: CodingJob, actor: Actor, now: number): CodingJobView {
  const {id, grantId, projectId, employeeId, title, branch, baseSha, headSha, revision,
    status, diffDigest, createdAt, updatedAt} = job;
  const owner = actor.role === 'owner';
  const local = owner && actor.id === 'local-owner';
  const mergeGates = job.mergeGates.map(gate =>
    gate.state === 'pending' && gate.expiresAt <= now ? {...gate, state:'expired' as const} : gate);
  const expired = status === 'awaiting_merge_approval' && !mergeGates.some(g => g.state === 'pending');
  return {
    id, grantId, projectId, employeeId, title, branch, baseSha, headSha, revision, diffDigest, createdAt, updatedAt,
    status: expired ? 'blocked' : status,
    reason: expired ? 'Approval expired. Run fresh QA.' : owner ? sanitizeSecretStrings(job.reason) : '',
    changedFiles: owner ? job.changedFiles : [],
    diff: owner ? sanitizeSecretStrings(job.diff) : '',
    previewHtml: local && job.previewHtml ? sanitizeSecretStrings(job.previewHtml) : null,
    qaReports: job.qaReports.map(({revision,status,checkedAt,findings}) =>
      ({revision,status,checkedAt,findings:local ? findings.map(v => sanitizeSecretStrings(v)) : []})),
    mergeGates,
  };
}
