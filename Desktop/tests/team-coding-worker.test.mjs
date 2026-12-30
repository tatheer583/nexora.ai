import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as nx from '../dist/main/core-exports.mjs';

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}
function sha(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function createFixtureRepo(root) {
  const repo = path.join(root, 'nested-workspace', 'fixture-app');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'calc.mjs'), 'export const add = (a, b) => a + b;\nexport const badge = () => "v1";\n');
  fs.writeFileSync(path.join(repo, 'src', 'preview.html'), '<!doctype html><html><body><h1>Fixture v1</h1></body></html>\n');
  fs.writeFileSync(path.join(repo, 'constraints.json'), '{"allowProd":false}\n');
  fs.writeFileSync(
    path.join(repo, 'tests', 'calc.test.mjs'),
    `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add, badge } from '../src/calc.mjs';\ntest('calc works', () => { assert.equal(add(2, 3), 5); assert.equal(badge(), 'v2'); });\n`,
  );
  git(repo, ['init', '-b', 'main']);
  git(repo, ['add', '.']);
  git(repo, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--no-gpg-sign', '-m', 'Initial fixture']);
  // Leave an uncommitted owner file in the original checkout (Codex #38541 / T3 #16524 regression)
  const dirtyFile = path.join(repo, 'OWNER_UNCOMMITTED.txt');
  fs.writeFileSync(dirtyFile, 'owner local draft — must never be touched or overwritten\n');
  const baseSha = git(repo, ['rev-parse', 'HEAD']);
  return { repo, dirtyFile, dirtyHash: sha(dirtyFile), baseSha };
}

test('supervised coding worker blocks missing, empty, non-git, and home checkouts before execution (Paperclip #9313)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-bad-ws-'));
  try {
    const missing = path.join(tmp, 'does-not-exist');
    const empty = path.join(tmp, 'empty-dir');
    const notGit = path.join(tmp, 'not-git');
    fs.mkdirSync(empty);
    fs.mkdirSync(notGit);
    fs.writeFileSync(path.join(notGit, 'readme.txt'), 'hi');

    assert.throws(() => nx.validateRepoRoot(missing), /missing/i);
    assert.throws(() => nx.validateRepoRoot(empty), /empty/i);
    assert.throws(() => nx.validateRepoRoot(notGit), /not a valid git repository/i);
    assert.throws(() => nx.validateRepoRoot(os.homedir()), /home directory/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 2 });
  }
});

test('supervised coding worker enforces path allowlists, self-constraint guard, isolated parallel worktrees, QA fix loop, and versioned human merge gate', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-coding-fixture-'));
  const worktreesDir = path.join(tmp, 'isolated-worktrees');
  fs.mkdirSync(worktreesDir);
  const { repo, dirtyFile, dirtyHash, baseSha } = createFixtureRepo(tmp);

  t.after(() => {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 2 });
  });

  // Non-owner cannot issue project coding grant
  assert.throws(
    () => nx.createProjectGrant('ws-1', 'viewer-1', {
      projectId: 'proj-1', repoRoot: repo, baseBranch: 'main', baseSha,
      allowedPaths: ['src'], forbiddenPaths: ['tests'],
      allowedChecks: [{ id: 'unit', label: 'Unit tests', command: 'node', args: ['--test', 'tests/calc.test.mjs'] }],
    }),
    /local owner/i,
  );

  // Disallow inline eval flags or secret args in allowlisted checks
  assert.throws(
    () => nx.createProjectGrant('ws-1', 'local-owner', {
      projectId: 'proj-1', repoRoot: repo, baseBranch: 'main', baseSha,
      allowedPaths: ['src'], forbiddenPaths: [],
      allowedChecks: [{ id: 'bad', label: 'Eval', command: 'node', args: ['-e', 'console.log(1)'] }],
    }),
    /Inline code evaluation/i,
  );

  const now = 1_767_100_000_000;
  const grant = nx.createProjectGrant(
    'ws-1',
    'local-owner',
    {
      projectId: 'proj-fixture',
      repoRoot: repo,
      baseBranch: 'main',
      baseSha,
      allowedPaths: ['src'],
      forbiddenPaths: ['src/secret'],
      allowedChecks: [{ id: 'unit', label: 'Fixture unit tests', command: 'node', args: ['--test', 'tests/calc.test.mjs'] }],
    },
    now,
  );

  // Self-constraint, traversal, forbidden path, and .env edits MUST be blocked!
  assert.throws(() => nx.resolveScopedFile(repo, 'constraints.json', ['src', 'constraints.json'], []), /Protected path/i);
  assert.throws(() => nx.resolveScopedFile(repo, '.env.local', ['.env.local', 'src'], []), /Protected path/i);
  assert.throws(() => nx.resolveScopedFile(repo, '../outside.js', ['src'], []), /traversal/i);
  assert.throws(() => nx.resolveScopedFile(repo, 'tests/calc.test.mjs', ['src'], []), /outside the grant/i);
  assert.throws(() => nx.resolveScopedFile(repo, 'src/secret/token.ts', ['src'], ['src/secret']), /forbiddenPaths/i);

  // Two parallel workers edit two isolated branches of the SAME nested project while original has uncommitted edits
  const [jobA, jobB] = await Promise.all([
    nx.runSupervisedCodingJob({
      grant,
      employeeId: 'coder-a',
      title: 'Initial attempt (still fails badge check)',
      worktreeParentDir: worktreesDir,
      edits: [
        { relativePath: 'src/calc.mjs', content: 'export const add = (a, b) => a + b;\nexport const badge = () => "v1-wip";\n' },
        { relativePath: 'src/preview.html', content: '<!doctype html><html><body><h1>Fixture WIP</h1></body></html>\n' },
      ],
      previewFile: 'src/preview.html',
      now,
    }),
    nx.runSupervisedCodingJob({
      grant,
      employeeId: 'coder-b',
      title: 'Parallel isolated branch update',
      worktreeParentDir: worktreesDir,
      edits: [
        { relativePath: 'src/calc.mjs', content: 'export const add = (a, b) => a + b;\nexport const badge = () => "v2";\n' },
        { relativePath: 'src/preview.html', content: '<!doctype html><html><body><h1>Fixture Parallel v2</h1></body></html>\n' },
      ],
      previewFile: 'src/preview.html',
      now,
    }),
  ]);

  try {
    // Verify worktree isolation and untouched original checkout (T3 #16524, Codex #38541)
    assert.notEqual(jobA.worktreePath, repo);
    assert.notEqual(jobB.worktreePath, repo);
    assert.notEqual(jobA.worktreePath, jobB.worktreePath);
    assert.notEqual(jobA.branch, jobB.branch);
    assert.equal(sha(dirtyFile), dirtyHash);
    assert.equal(git(repo, ['rev-parse', 'HEAD']), baseSha);

    // Worker A failed the unit test -> independent QA requests changes
    assert.equal(jobA.status, 'qa_failed');
    await nx.runCodingQa(jobA, grant, { now: now + 5_000 });
    assert.equal(jobA.status, 'qa_failed');
    assert.equal(jobA.qaReports[0].status, 'changes_requested');
    assert.equal(jobA.mergeGates.length, 0);

    // Worker A responds to QA with a scoped fix in its isolated branch
    await nx.applyQaFix({
      job: jobA,
      grant,
      edits: [
        { relativePath: 'src/calc.mjs', content: 'export const add = (a, b) => a + b;\nexport const badge = () => "v2";\n' },
        { relativePath: 'src/preview.html', content: '<!doctype html><html><body><h1>Fixture v2 Verified</h1></body></html>\n' },
      ],
      commitMessage: 'Fix badge to v2 after QA',
      previewFile: 'src/preview.html',
      now: now + 10_000,
    });
    assert.equal(jobA.revision, 2);
    assert.equal(jobA.status, 'running');
    assert.match(jobA.previewHtml, /Fixture v2 Verified/);

    // Independent QA passes rev 2 -> issues versioned human merge gate
    await nx.runCodingQa(jobA, grant, { now: now + 15_000 });
    assert.equal(jobA.status, 'awaiting_merge_approval');
    assert.equal(jobA.qaReports[0].status, 'passed');
    assert.equal(jobA.mergeGates.length, 1);
    const gateV2 = jobA.mergeGates[0];
    assert.equal(gateV2.state, 'pending');

    // Viewer cannot approve merge; wrong digest rejected
    assert.throws(
      () => nx.decideCodingMerge({ job: jobA, actorId: 'browser-v', actorRole: 'viewer', gateId: gateV2.id, revision: gateV2.revision, digest: gateV2.digest, accept: true, now: now + 20_000 }),
      /owner/i,
    );
    assert.throws(
      () => nx.decideCodingMerge({ job: jobA, actorId: 'local-owner', actorRole: 'owner', gateId: gateV2.id, revision: gateV2.revision, digest: 'forged', accept: true, now: now + 20_000 }),
      /digest/i,
    );

    // Owner approves rev 2
    nx.decideCodingMerge({ job: jobA, actorId: 'local-owner', actorRole: 'owner', gateId: gateV2.id, revision: gateV2.revision, digest: gateV2.digest, accept: true, now: now + 20_000 });
    assert.equal(jobA.status, 'approved');
    assert.equal(jobA.mergeGates[0].state, 'approved');

    // Any post-approval edit MUST invalidate the earlier merge approval!
    await nx.applyQaFix({
      job: jobA,
      grant,
      edits: [{ relativePath: 'src/preview.html', content: '<!doctype html><html><body><h1>Fixture v2.1</h1></body></html>\n' }],
      commitMessage: 'Post-approval tweak',
      previewFile: 'src/preview.html',
      now: now + 25_000,
    });
    assert.equal(jobA.mergeGates[0].state, 'invalidated');
    assert.throws(
      () => nx.decideCodingMerge({ job: jobA, actorId: 'local-owner', actorRole: 'owner', gateId: gateV2.id, revision: gateV2.revision, digest: gateV2.digest, accept: true, now: now + 26_000 }),
      /no longer pending/i,
    );

    // Original repo HEAD and uncommitted file remain 100% untouched
    assert.equal(git(repo, ['rev-parse', 'HEAD']), baseSha);
    assert.equal(sha(dirtyFile), dirtyHash);
  } finally {
    nx.cleanupCodingWorktree(repo, jobA.worktreePath);
    nx.cleanupCodingWorktree(repo, jobB.worktreePath);
  }
  assert.equal(fs.existsSync(jobA.worktreePath), false);
  assert.equal(fs.existsSync(jobB.worktreePath), false);
  assert.equal(sha(dirtyFile), dirtyHash);
});
