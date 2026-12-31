import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as nx from '../dist/main/core-exports.mjs';
import { makeTeam } from './team-fixture.mjs';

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

function reviewFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-review-'));
  t.after(() => fs.rmSync(tmp, { recursive:true, force:true, maxRetries:2 }));
  const f = makeTeam(t);
  const {repo, baseSha, dirtyFile, dirtyHash} = createFixtureRepo(tmp);
  const input = {
    projectId:'bakery-review', repoRoot:repo, baseBranch:'main', baseSha,
    allowedPaths:['src'], forbiddenPaths:['src/private'],
    allowedChecks:[{id:'unit', label:'Unit tests', command:'node', args:['--test', 'tests/calc.test.mjs']}],
    expiresInMs:60_000,
  };
  const run = grant => nx.runSupervisedCodingJob({
    grant, employeeId:'coder', title:'Update badge', worktreeParentDir:tmp, now:f.clock(),
    edits:[{relativePath:'src/calc.mjs',content:'export const add = (a,b) => a+b;\nexport const badge = () => "v2";\n'}],
    previewFile:'src/preview.html',
  });
  return {f, input, run, dirtyFile, dirtyHash};
}

test('grant requires an exact branch, commit, protected checks and unambiguous relative paths', t => {
  const {f,input}=reviewFixture(t);
  const create = change => f.cmd({op:'grant-create',input:{...input,...change}});
  assert.throws(()=>create({baseBranch:'not-the-current-branch'}),/branch/i);
  assert.throws(()=>create({baseSha:''}),/commit/i);
  for(const args of [['--eval=0'],['--test','../unscoped.mjs'],['--test','--watch'],['--test','src/calc.mjs']]) {
    assert.throws(()=>create({allowedChecks:[{...input.allowedChecks[0],args}]}));
  }
  for (const path of ['src/.env','src/.git/config','src/./private/draft.js','src/PRIVATE/draft.js','src/.nexora-night/log.txt']) {
    assert.throws(()=>nx.resolveScopedFile(input.repoRoot,path,input.allowedPaths,input.forbiddenPaths));
  }
  assert.equal(f.cmd({op:'coding-state'}).grants.length,0);
});

test('a fresh QA failure invalidates earlier approvals and stale approvals cannot outlive their grant', async t => {
  const {f,input,run}=reviewFixture(t);
  const grant = f.cmd({op:'grant-create',input});
  const job = await run(grant);
  await nx.runCodingQa(job,grant,{now:f.clock()+10});
  const gate = job.mergeGates[0];
  await nx.runCodingQa(job,grant,{now:f.clock()+20,extraFindings:['The owner requested changes.']});
  assert.equal(job.status,'qa_failed');
  assert.equal(gate.state,'invalidated');
  assert.ok(gate.expiresAt <= grant.expiresAt);
  assert.throws(()=>nx.decideCodingMerge({job, actorId:f.actor.id,actorRole:'owner', gateId:gate.id,
    revision:gate.revision,digest:gate.digest,accept:true,now:f.clock()+30}));
  assert.equal(job.status,'qa_failed');
});

test('a browser summary omits local paths, output and preview markup, preserving owner-only review', async t => {
  const {f,input,run}=reviewFixture(t);
  const grant = f.cmd({op:'grant-create',input});
  const job = await run(grant);
  await nx.runCodingQa(job,grant,{now:f.clock()});
  nx.saveStoredCodingJob(f.team.store(f.ws.id),job);
  const read = role=>f.team.command({id:'browser-test',role,workspace:f.ws.id},{op:'coding-state'});
  const viewer = read('viewer');
  const owner = read('owner');
  for(const state of [viewer,owner]){
    assert.equal(state.jobs[0].mergeGates[0].state,'pending');
    assert.equal(Object.hasOwn(state.jobs[0],'worktreePath'),false);
    assert.equal(Object.hasOwn(state.jobs[0],'checks'),false);
    assert.equal(Object.hasOwn(state.jobs[0].qaReports[0],'checks'),false);
    assert.ok(!state.grants[0].repoRoot);
    assert.ok(!state.jobs[0].previewHtml);
    assert.ok(!JSON.stringify(state).includes('tests/calc.test.mjs'));
  }
  assert.ok(!viewer.jobs[0].diff);
  assert.equal(owner.jobs[0].diff,job.diff);
  assert.equal(f.cmd({op:'coding-state'}).grants[0].repoRoot,grant.repoRoot);
});

test('merge review rejects invalid choices, altered records, dirty worktrees and revoked grants', async t => {
  const {f,input,run,dirtyFile,dirtyHash}=reviewFixture(t);
  const grant = f.cmd({op:'grant-create',input});
  const job = await run(grant);
  await nx.runCodingQa(job,grant,{now:f.clock()});
  const store=f.team.store(f.ws.id);
  nx.saveStoredCodingJob(store,job);
  const gate=job.mergeGates[0];
  const decide = accept => f.cmd({op:'merge-decide', jobId:job.id,gateId:gate.id,revision:gate.revision,digest:gate.digest,accept});
  assert.throws(()=>decide('false'),/choice|boolean/i);
  nx.saveStoredCodingJob(store,{...job,diff:'stale display'});
  assert.throws(()=>decide(true),/diff/i);
  nx.saveStoredCodingJob(store,job);
  const changed = path.join(job.worktreePath,'src','calc.mjs');
  const verified = fs.readFileSync(changed);
  fs.appendFileSync(changed,'// Unreviewed edit\n');
  assert.throws(()=>decide(true),/worktree|changed/i);
  assert.throws(()=>nx.cleanupCodingWorktree(input.repoRoot,job.worktreePath));
  assert.ok(fs.existsSync(changed));
  fs.writeFileSync(changed, verified);
  f.cmd({op:'grant-revoke',id:grant.id});
  assert.throws(()=>decide(true),/revoked|grant|invalidated/i);
  const stored=f.cmd({op:'coding-state'}).jobs[0];
  assert.equal(stored.mergeGates[0].state,'invalidated');
  assert.equal(stored.status,'blocked');
  assert.equal(sha(dirtyFile),dirtyHash);
  nx.cleanupCodingWorktree(input.repoRoot,job.worktreePath);
});
