import React, { useEffect, useState } from 'react';
import type { CodingJobView, ProjectGrantView, Summary, TeamClient } from '../shared/team';
import { Button, message, PairLine, short, when } from './ui';

export function CodingPanel({
  state,
  client,
  manage,
}: {
  state: Summary;
  client: TeamClient;
  manage: boolean;
}) {
  const [grants, setGrants] = useState<ProjectGrantView[]>([]);
  const [jobs, setJobs] = useState<CodingJobView[]>([]);
  const [projectId, setProjectId] = useState('');
  const [repoRoot, setRepoRoot] = useState('');
  const [baseBranch, setBaseBranch] = useState('main');
  const [baseSha, setBaseSha] = useState('');
  const [allowedPaths, setAllowedPaths] = useState('src');
  const [forbiddenPaths, setForbiddenPaths] = useState('src/secrets');
  const [checkArgs, setCheckArgs] = useState('--test tests/unit.test.mjs');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isOwner = state.actor.role === 'owner';

  async function refresh() {
    try {
      const data = await client.request({ op: 'coding-state' });
      setGrants(data.grants);
      setJobs(data.jobs);
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, [client, state.workspace, state.seq]);

  async function createGrant() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const parsedAllowed = allowedPaths.split(',').map((s) => s.trim()).filter(Boolean);
      const parsedForbidden = forbiddenPaths.split(',').map((s) => s.trim()).filter(Boolean);
      const parsedArgs = checkArgs.trim().split(/\s+/).filter(Boolean);
      const g = await client.request({
        op: 'grant-create',
        input: {
          projectId: projectId.trim(),
          repoRoot: repoRoot.trim(),
          baseBranch: baseBranch.trim(),
          baseSha: baseSha.trim(),
          allowedPaths: parsedAllowed,
          forbiddenPaths: parsedForbidden,
          allowedChecks: [{ id: 'unit-check', label: 'Allowlisted node check', command: 'node', args: parsedArgs }],
        },
      });
      setNotice(`Approved project grant ${g.projectId} (${short(g.id)}).`);
      setProjectId('');
      setRepoRoot('');
      setBaseSha('');
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function revokeGrant(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const g = await client.request({ op: 'grant-revoke', id });
      setNotice(`Revoked project grant ${g.projectId}.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function decideMerge(jobId: string, gateId: string, revision: number, digest: string, accept: boolean) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await client.request({ op: 'merge-decide', jobId, gateId, revision, digest, accept });
      setNotice(`Merge gate for ${updated.branch} marked ${updated.status}.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const pendingMerges = jobs.reduce((sum, j) => sum + j.mergeGates.filter((g) => g.state === 'pending').length, 0);

  return (
    <details className="nx-panel">
      <summary>
        Supervised coding grants &amp; merge gates ({grants.length} grants · {jobs.length} jobs
        {pendingMerges > 0 ? ` · ${pendingMerges} pending` : ''})
      </summary>
      <p>{isOwner
        ? 'Review each proposed change and its latest test result. Approval records a decision. Merging stays manual.'
        : 'View progress here. Only an owner can review code or decide on a merge.'}</p>

      {grants.map((g) => (
        <details key={g.id} className="nx-fold">
          <summary>
            Grant {g.projectId} · {g.state} · {g.baseBranch} ({short(g.baseSha)})
          </summary>
          {manage && <>
          <PairLine label="Repository">{g.repoRoot}</PairLine>
          <PairLine label="Allowed paths">{g.allowedPaths.join(', ')}</PairLine>
          <PairLine label="Forbidden paths">{g.forbiddenPaths.join(', ') || 'Protected defaults only'}</PairLine>
          <PairLine label="Checks">{g.allowedChecks.map((c) => `${c.command} ${c.args.join(' ')}`).join('; ')}</PairLine>
          </>}
          <PairLine label="Expires">{when(g.expiresAt)}</PairLine>
          {manage && g.state === 'active' && (
            <div className="nx-actions">
              <Button tone="danger" disabled={busy} onClick={() => revokeGrant(g.id)}>
                Revoke grant
              </Button>
            </div>
          )}
        </details>
      ))}

      {manage && (
        <details className="nx-fold">
          <summary>Approve new per-project coding grant</summary>
          <p>Use a trusted checkout. This saves a grant for the standalone worker. It does not start a job or isolate untrusted programs.</p>
          <div className="nx-stack">
            <label>
              Project ID
              <input value={projectId} maxLength={80} placeholder="fixture-app" onChange={(e) => setProjectId(e.target.value)} />
            </label>
            <label>
              Git repository root path (must exist on this device; home directory refused)
              <input value={repoRoot} placeholder="A:\path\to\git-repo" onChange={(e) => setRepoRoot(e.target.value)} />
            </label>
            <div className="nx-actions">
              <label>
                Base branch
                <input value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} />
              </label>
              <label>
                Exact base HEAD SHA
                <input value={baseSha} placeholder="40-char git SHA" onChange={(e) => setBaseSha(e.target.value)} />
              </label>
            </div>
            <label>
              Allowed paths (comma-separated relative prefixes)
              <input value={allowedPaths} onChange={(e) => setAllowedPaths(e.target.value)} />
            </label>
            <label>
              Forbidden paths (comma-separated relative prefixes)
              <input value={forbiddenPaths} onChange={(e) => setForbiddenPaths(e.target.value)} />
            </label>
            <label>
              Node check (for example, --test tests/unit.test.mjs). Keep tests outside writable paths.
              <input value={checkArgs} onChange={(e) => setCheckArgs(e.target.value)} />
            </label>
            <Button
              tone="solid"
              disabled={busy || !projectId.trim() || !repoRoot.trim() || !baseSha.trim() || !allowedPaths.trim() || !checkArgs.trim()}
              onClick={createGrant}
            >
              Approve project grant
            </Button>
          </div>
        </details>
      )}

      {jobs.map((job) => (
        <details key={job.id} className="nx-fold">
          <summary>
            Job {job.title} · {job.branch} · {job.status} (rev {job.revision})
          </summary>
          {job.reason && <p>{job.reason}</p>}
          {job.qaReports[0] && <PairLine label="Latest QA">{job.qaReports[0].status.replaceAll('_', ' ')} · revision {job.qaReports[0].revision}</PairLine>}
          <PairLine label="HEAD">{job.headSha ? short(job.headSha) : 'Pending'} (base {short(job.baseSha)})</PairLine>
          {isOwner && <PairLine label="Changed files">{job.changedFiles.join(', ') || 'None'}</PairLine>}
          <PairLine label="Diff SHA-256"><code>{short(job.diffDigest)}</code></PairLine>
          {job.diff && (
            <details>
              <summary>Inspect diff</summary>
              <pre tabIndex={0}>{job.diff}</pre>
            </details>
          )}
          {manage && job.previewHtml && <details className="nx-fold">
            <summary>Preview source (plain text)</summary>
            <pre tabIndex={0}>{job.previewHtml}</pre>
          </details>}
          {job.mergeGates.map((gate) => (
            <div key={gate.id} className="nx-soft">
              <strong>Merge gate · rev {gate.revision} · {gate.state}</strong>
              <PairLine label="Branch / HEAD">{gate.branch} · {short(gate.headSha)}</PairLine>
              <PairLine label="Expires">{when(gate.expiresAt)}</PairLine>
              <PairLine label="Gate digest"><code>{short(gate.digest)}</code></PairLine>
              {isOwner && gate.state === 'pending' && (
                <div className="nx-actions">
                  <Button tone="solid" disabled={busy || !job.diff || job.status !== 'awaiting_merge_approval'} onClick={() => decideMerge(job.id, gate.id, gate.revision, gate.digest, true)}>
                    Approve merge gate
                  </Button>
                  <Button tone="danger" disabled={busy} onClick={() => decideMerge(job.id, gate.id, gate.revision, gate.digest, false)}>
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </details>
      ))}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
