import React, { useEffect, useState } from 'react';
import type {
  Duty,
  SkillInputView,
  SkillPreviewView,
  SkillRecordView,
  SkillRightView,
  Summary,
  TeamClient,
} from '../shared/team';
import { Button, message, PairLine, short, when } from './ui';

const ALL_DUTIES: Duty[] = ['catalog', 'estimate', 'review'];
const ALL_RIGHTS: Array<{ id: SkillRightView; label: string }> = [
  { id: 'read_brief', label: 'Read brief' },
  { id: 'draft_catalog', label: 'Draft catalog' },
  { id: 'calculate_quote', label: 'Calculate quote' },
  { id: 'run_local_qa', label: 'Run local QA' },
  { id: 'read_workspace_knowledge', label: 'Read workspace knowledge' },
];

export function SkillsPanel({
  state,
  client,
  manage,
}: {
  state: Summary;
  client: TeamClient;
  manage: boolean;
}) {
  const [skills, setSkills] = useState<SkillRecordView[]>([]);
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState('local-author');
  const [instructions, setInstructions] = useState('');
  const [duties, setDuties] = useState<Duty[]>(['catalog']);
  const [rights, setRights] = useState<SkillRightView[]>(['read_brief', 'draft_catalog']);
  const [preview, setPreview] = useState<SkillPreviewView | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setSkills(await client.request({ op: 'skills' }));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, [client, state.workspace, state.seq]);

  function toggleDuty(d: Duty) {
    setPreview(null);
    setDuties((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }
  function toggleRight(r: SkillRightView) {
    setPreview(null);
    setRights((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  }

  function buildInput(): SkillInputView {
    return { slug: slug.trim(), name: name.trim(), description: description.trim(), duties, requestedRights: rights, instructions: instructions.trim(), source: source.trim() || 'local-author' };
  }

  async function previewSkill() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setPreview(await client.request({ op: 'skill-preview', input: buildInput() }));
    } catch (e) {
      setPreview(null);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await client.request({ op: 'skill-draft', input: buildInput() });
      setPreview(null);
      setSlug('');
      setName('');
      setDescription('');
      setInstructions('');
      setNotice(`Saved draft ${saved.slug} v${saved.version}. Approve its digest below before active task retrieval.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, action: 'approve' | 'revoke' | 'rollback', extra?: { digest?: string; targetVersion?: number }) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await client.request({ op: 'skill-control', id, action, ...extra });
      setNotice(`Skill ${res.slug} v${res.version} is now ${res.state}.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="nx-panel">
      <summary>Versioned skills registry ({skills.length})</summary>
      <p>
        Author or import versioned skills. Requested rights are previewed and checked against prompt-injection and forbidden-right rules
        before saving; only approved skills enter task retrieval.
      </p>

      {skills.length === 0 ? (
        <small>No skills stored yet.</small>
      ) : (
        skills.map((sk) => (
          <details key={sk.id} className="nx-fold">
            <summary>
              {sk.name} ({sk.slug} · v{sk.version}) · {sk.state}
            </summary>
            <p>{sk.description}</p>
            <PairLine label="Duties">{sk.duties.join(', ')}</PairLine>
            <PairLine label="Requested rights">{sk.requestedRights.join(', ')}</PairLine>
            <PairLine label="Provenance">
              {sk.provenance.source} · {sk.provenance.author} · {when(sk.provenance.createdAt)}
            </PairLine>
            <PairLine label="Digest">
              <code>{short(sk.digest)}</code>
            </PairLine>
            <pre tabIndex={0}>{sk.instructions}</pre>
            {manage && (
              <div className="nx-actions">
                {sk.state === 'draft' && (
                  <Button tone="solid" disabled={busy} onClick={() => act(sk.id, 'approve', { digest: sk.digest })}>
                    Approve v{sk.version}
                  </Button>
                )}
                {sk.state !== 'revoked' && (
                  <Button tone="danger" disabled={busy} onClick={() => act(sk.id, 'revoke')}>
                    Revoke
                  </Button>
                )}
                {sk.version > 1 && (
                  <Button disabled={busy} onClick={() => act(sk.id, 'rollback', { targetVersion: sk.version - 1 })}>
                    Rollback to v{sk.version - 1} (as draft)
                  </Button>
                )}
              </div>
            )}
          </details>
        ))
      )}

      {manage && (
        <details className="nx-fold">
          <summary>Author or import a skill</summary>
          <div className="nx-stack">
            <label>
              Slug
              <input value={slug} maxLength={60} placeholder="bakery-catalog-grid" onChange={(e) => { setSlug(e.target.value); setPreview(null); }} />
            </label>
            <label>
              Name
              <input value={name} maxLength={80} placeholder="Bakery Catalog Grid" onChange={(e) => { setName(e.target.value); setPreview(null); }} />
            </label>
            <label>
              Description
              <input value={description} maxLength={240} placeholder="Accessible product card layout rules" onChange={(e) => { setDescription(e.target.value); setPreview(null); }} />
            </label>
            <label>
              Provenance source
              <input value={source} maxLength={120} onChange={(e) => { setSource(e.target.value); setPreview(null); }} />
            </label>
            <div className="nx-actions">
              <small>Target duties:</small>
              {ALL_DUTIES.map((d) => (
                <Button key={d} tone={duties.includes(d) ? 'solid' : ''} onClick={() => toggleDuty(d)}>
                  {d}
                </Button>
              ))}
            </div>
            <div className="nx-actions">
              <small>Requested rights:</small>
              {ALL_RIGHTS.map((r) => (
                <Button key={r.id} tone={rights.includes(r.id) ? 'solid' : ''} onClick={() => toggleRight(r.id)}>
                  {r.label}
                </Button>
              ))}
            </div>
            <label>
              Instructions
              <textarea rows={4} maxLength={4000} value={instructions} onChange={(e) => { setInstructions(e.target.value); setPreview(null); }} />
            </label>
            {preview ? (
              <div className="nx-soft">
                <strong>Rights preview verified safe</strong>
                <PairLine label="Rights">{preview.requestedRights.join(', ')}</PairLine>
                <PairLine label="Approval digest"><code>{short(preview.approvalDigest)}</code></PairLine>
                {preview.warnings.map((w, i) => <small key={i}>{w}</small>)}
                <div className="nx-actions">
                  <Button disabled={busy} onClick={() => setPreview(null)}>Edit</Button>
                  <Button tone="solid" disabled={busy} onClick={saveDraft}>Save skill draft</Button>
                </div>
              </div>
            ) : (
              <Button disabled={busy || !slug.trim() || !name.trim() || !description.trim() || !instructions.trim() || !duties.length || !rights.length} onClick={previewSkill}>
                Preview requested rights
              </Button>
            )}
          </div>
        </details>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
