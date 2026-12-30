import React, { useEffect, useState } from 'react';
import type {
  BridgeBindingView,
  BridgeStatusView,
  CompanyImportPreviewView,
  ImportConflictView,
  LegacyPhoneNoteView,
  MorningDigestView,
  PhoneImportPreviewView,
  Summary,
  TeamClient,
} from '../shared/team';
import { aed, Button, message, PairLine, short } from './ui';
import { saveOutput } from './RunView';

function parsePhonePayload(raw: string): LegacyPhoneNoteView[] {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw Error('Paste exported phone notes JSON or Markdown first.');
  if (trimmed.startsWith('[')) {
    const arr = JSON.parse(trimmed);
    if (!Array.isArray(arr) || !arr.length) throw Error('Expected a non-empty JSON array of phone notes.');
    return arr as LegacyPhoneNoteView[];
  }
  const header = /^# ([^\r\n]{1,140})\r?\n\r?\n/.exec(trimmed);
  const title = header?.[1]?.trim() || 'Imported phone note';
  const notes = header ? trimmed.slice(header[0].length).trim() : trimmed;
  return [{ title, notes: notes || title, done: false, app: 'Gemini' }];
}

export function GovernancePanel({
  state,
  client,
  manage,
}: {
  state: Summary;
  client: TeamClient;
  manage: boolean;
}) {
  const [digest, setDigest] = useState<MorningDigestView | null>(null);
  const [bridge, setBridge] = useState<BridgeStatusView | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Paperclip Bridge setup form state
  const [pcEndpoint, setPcEndpoint] = useState('');
  const [pcCompany, setPcCompany] = useState('');
  const [pcProject, setPcProject] = useState('');
  const [pcCredRef, setPcCredRef] = useState('');
  const [bindKind, setBindKind] = useState<BridgeBindingView['kind']>('project');
  const [bindLocal, setBindLocal] = useState('');
  const [bindRemote, setBindRemote] = useState('');
  const [bindAuthority, setBindAuthority] = useState<'nexora' | 'paperclip'>('nexora');

  // Company Dry-Run Import Wizard state
  const [bundleText, setBundleText] = useState('');
  const [conflictPolicy, setConflictPolicy] = useState<ImportConflictView>('rename');
  const [importPreview, setImportPreview] = useState<CompanyImportPreviewView | null>(null);

  // Legacy Phone-Notes Import Wizard state (zero automatic reading!)
  const [phoneText, setPhoneText] = useState('');
  const [phoneConflict, setPhoneConflict] = useState<'skip' | 'rename'>('skip');
  const [phonePreview, setPhonePreview] = useState<PhoneImportPreviewView | null>(null);

  const isOwner = state.actor.role === 'owner';

  async function refresh() {
    try {
      const [d, b] = await Promise.all([
        client.request({ op: 'digest' }),
        client.request({ op: 'bridge-status' }),
      ]);
      setDigest(d);
      setBridge(b);
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, [client, state.workspace, state.seq]);

  async function downloadCompanyBundle() {
    setError('');
    setNotice('');
    try {
      const bundle = await client.request({ op: 'export-company' });
      saveOutput(
        'nexora-company-bundle.json',
        new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
      );
      setNotice(`Exported secret-free bundle (SHA-256 ${short(bundle.bundleSha256)}). Zero secrets included.`);
    } catch (e) {
      setError(message(e));
    }
  }

  async function previewCompanyImport() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const parsed = JSON.parse(bundleText);
      const prev = await client.request({ op: 'import-company-preview', bundle: parsed, conflictPolicy });
      setImportPreview(prev);
    } catch (e) {
      setImportPreview(null);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyCompanyImportAction() {
    if (!importPreview) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const parsed = JSON.parse(bundleText);
      const res = await client.request({
        op: 'import-company-apply',
        bundle: parsed,
        conflictPolicy,
        digest: importPreview.importDigest,
      });
      setImportPreview(null);
      setBundleText('');
      setNotice(`Imported ${res.importedStaff} inactive staff and ${res.importedSkills} draft skills (${res.skipped} skipped).`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function probePaperclip() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const cfg = await client.request({
        op: 'bridge-probe',
        endpoint: pcEndpoint.trim(),
        paperclipCompanyId: pcCompany.trim(),
        paperclipProjectId: pcProject.trim(),
        credentialRef: pcCredRef.trim() || null,
      });
      setNotice(`Paperclip probe finished: ${cfg?.state ?? 'disconnected'}${cfg?.serverVersion ? ' · v' + cfg.serverVersion : ''}.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function addBinding() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const b = await client.request({
        op: 'bridge-bind',
        kind: bindKind,
        localId: bindLocal.trim(),
        remoteId: bindRemote.trim(),
        authority: bindAuthority,
      });
      setBindLocal('');
      setBindRemote('');
      setNotice(`Bound ${b.kind} ${b.localId} ↔ ${b.remoteId} (${b.authority} authoritative).`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function reconcileBinding(bindingId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const b = await client.request({ op: 'bridge-reconcile', bindingId });
      setNotice(`Reconciled ${b.remoteId}: ${b.state} (${b.remoteStatus}).`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function transferAuthority(b: BridgeBindingView) {
    const nextAuth = b.authority === 'nexora' ? 'paperclip' : 'nexora';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await client.request({
        op: 'bridge-transfer',
        bindingId: b.id,
        toAuthority: nextAuth,
        reason: `Explicit owner transfer to ${nextAuth}`,
      });
      setNotice(`Transferred ${updated.localId} authority to ${updated.authority}.`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function loadBrowserPhoneNotesExplicitly() {
    setError('');
    setNotice('');
    try {
      const raw = window.localStorage.getItem('nexora:mobile:v1');
      if (!raw || raw === '[]') {
        setNotice('No browser-only phone notes found in localStorage on this origin. You can still paste or upload an exported .md or .json file.');
        return;
      }
      setPhoneText(raw);
      setPhonePreview(null);
      setNotice('Loaded local browser notes into the preview box. Nothing has been imported yet — review and click Preview.');
    } catch {
      setError('Could not read browser storage on this origin.');
    }
  }

  async function previewPhoneNotes() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const items = parsePhonePayload(phoneText);
      const prev = await client.request({ op: 'phone-import-preview', items, conflictPolicy: phoneConflict });
      setPhonePreview(prev);
    } catch (e) {
      setPhonePreview(null);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyPhoneNotes() {
    if (!phonePreview) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const items = parsePhonePayload(phoneText);
      const res = await client.request({
        op: 'phone-import-apply',
        items,
        conflictPolicy: phoneConflict,
        digest: phonePreview.importDigest,
      });
      setPhonePreview(null);
      setPhoneText('');
      setNotice(`Imported ${res.imported} phone note(s) into workspace knowledge (${res.skipped} duplicate(s) skipped).`);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nx-stack">
      {digest && (
        <section className="nx-panel">
          <div className="nx-row">
            <h3>Morning digest</h3>
            <small>{digest.company}</small>
          </div>
          <PairLine label="Verified outcomes">
            {digest.verifiedOutcomes.completedGoals} complete · {digest.verifiedOutcomes.awaitingApprovalGoals} in review ·{' '}
            {digest.verifiedOutcomes.verifiedArtifacts} verified files
          </PairLine>
          <PairLine label="Wasted / interrupted">
            {digest.wastedActivity.retries} retries · {digest.wastedActivity.cancelledOrExpiredAttempts} stopped/expired ·{' '}
            {digest.wastedActivity.blockedTasks} blocked
          </PairLine>
          <PairLine label="Queued decisions">
            {digest.queuedDecisions.pendingProposalReviews} reviews · {digest.queuedDecisions.pendingHires} hires ·{' '}
            {digest.queuedDecisions.activeBridgeConflicts} bridge conflicts
          </PairLine>
          <PairLine label="Draft quotes vs receipts">
            {aed(digest.financialSummary.draftQuotesFilsAed)} draft ·{' '}
            {Object.keys(digest.financialSummary.recordedReceiptsByCurrency).length
              ? Object.entries(digest.financialSummary.recordedReceiptsByCurrency)
                  .map(([cur, cents]) => `${cur} ${(cents / 100).toFixed(2)}`)
                  .join(', ')
              : 'No recorded receipts'}
          </PairLine>
          {digest.stalled.length > 0 && (
            <details className="nx-fold">
              <summary>Stalled / waiting items ({digest.stalled.length})</summary>
              {digest.stalled.map((item) => (
                <PairLine key={`${item.scope}-${item.id}`} label={`${item.title} (${item.status})`}>
                  {item.why} Next: {item.nextAction}
                </PairLine>
              ))}
            </details>
          )}
          <small>{digest.financialSummary.note}</small>
        </section>
      )}

      <details className="nx-panel">
        <summary>Paperclip bridge setup &amp; bindings ({bridge?.bindingsCount ?? 0})</summary>
        {bridge && (
          <>
            <PairLine label="Paperclip bridge">
              {bridge.enabled ? bridge.config?.state ?? 'Enabled (not yet probed)' : 'Off · standalone mode (zero external dependency)'}
            </PairLine>
            {bridge.config && (
              <>
                <PairLine label="Endpoint">{bridge.config.endpoint}</PairLine>
                <PairLine label="Server version">{bridge.config.serverVersion ?? 'Unconfirmed'}</PairLine>
                <PairLine label="Bindings &amp; outbox">
                  {bridge.bindingsCount} bindings · {bridge.conflictsCount} conflicts · {bridge.pendingOutboxCount} pending outbox
                </PairLine>
                {bridge.config.lastError && <p className="nx-flag">{bridge.config.lastError}</p>}
              </>
            )}
            {bridge.bindings.map((b) => (
              <details key={b.id} className="nx-fold">
                <summary>
                  {b.kind}: {b.localId} ↔ {b.remoteId} · {b.authority} · {b.state}
                </summary>
                <PairLine label="Remote status">{b.remoteStatus} (rev {b.revision})</PairLine>
                <PairLine label="Canonical spend">{b.canonicalCashMicros === null ? 'Unpriced / none' : `$${(b.canonicalCashMicros / 1e6).toFixed(4)}`}</PairLine>
                <PairLine label="Approvals">
                  External observed: {b.externalApprovalObserved ? 'Yes (observation only)' : 'No'} · Local owner: {b.localOwnerApproved ? 'Approved' : 'Pending'}
                </PairLine>
                {manage && (
                  <div className="nx-actions">
                    <Button disabled={busy} onClick={() => reconcileBinding(b.id)}>Reconcile remote status</Button>
                    <Button disabled={busy} onClick={() => transferAuthority(b)}>
                      Transfer authority to {b.authority === 'nexora' ? 'paperclip' : 'nexora'}
                    </Button>
                  </div>
                )}
              </details>
            ))}
          </>
        )}
        {manage && bridge?.enabled && (
          <>
            <details className="nx-fold">
              <summary>Probe Paperclip HTTP API (read-only)</summary>
              <div className="nx-stack">
                <label>
                  Paperclip endpoint (HTTPS or loopback http://127.0.0.1)
                  <input value={pcEndpoint} placeholder="http://127.0.0.1:4200" onChange={(e) => setPcEndpoint(e.target.value)} />
                </label>
                <div className="nx-actions">
                  <label>Company ID<input value={pcCompany} placeholder="pc-company-1" onChange={(e) => setPcCompany(e.target.value)} /></label>
                  <label>Project ID<input value={pcProject} placeholder="pc-project-1" onChange={(e) => setPcProject(e.target.value)} /></label>
                </div>
                <label>
                  Server-side keychain credential ref (optional; never paste raw tokens)
                  <input value={pcCredRef} placeholder="paperclip_api_key_ref" onChange={(e) => setPcCredRef(e.target.value)} />
                </label>
                <Button tone="solid" disabled={busy || !pcEndpoint.trim() || !pcCompany.trim() || !pcProject.trim()} onClick={probePaperclip}>
                  Probe Paperclip (read-only)
                </Button>
              </div>
            </details>
            <details className="nx-fold">
              <summary>Bind a scoped resource</summary>
              <div className="nx-stack">
                <div className="nx-actions">
                  <label>
                    Kind
                    <select value={bindKind} onChange={(e) => setBindKind(e.target.value as BridgeBindingView['kind'])}>
                      {['company', 'project', 'goal', 'employee', 'issue', 'run', 'artifact'].map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </label>
                  <label>
                    Authoritative dispatcher
                    <select value={bindAuthority} onChange={(e) => setBindAuthority(e.target.value as 'nexora' | 'paperclip')}>
                      <option value="nexora">Nexora dispatches locally</option>
                      <option value="paperclip">Paperclip owns execution</option>
                    </select>
                  </label>
                </div>
                <div className="nx-actions">
                  <label>Local ID<input value={bindLocal} placeholder="local-proj-1" onChange={(e) => setBindLocal(e.target.value)} /></label>
                  <label>Remote Paperclip ID<input value={bindRemote} placeholder="pc-proj-1" onChange={(e) => setBindRemote(e.target.value)} /></label>
                </div>
                <Button disabled={busy || !bindLocal.trim() || !bindRemote.trim()} onClick={addBinding}>Bind resource</Button>
              </div>
            </details>
          </>
        )}
      </details>

      <details className="nx-panel">
        <summary>Company portability (export &amp; dry-run import wizard)</summary>
        <p>
          Export staff structure, routing policy, and approved skills with zero secrets. Dry-run import verifies checksums,
          remaps IDs deterministically, and installs imported staff as inactive and skills as draft.
        </p>
        {manage && (
          <div className="nx-actions">
            <Button icon="down" onClick={downloadCompanyBundle}>
              Export secret-free company bundle
            </Button>
          </div>
        )}
        {manage && (
          <details className="nx-fold">
            <summary>Import company bundle (dry-run preview)</summary>
            <div className="nx-stack">
              <label>
                Conflict handling
                <select value={conflictPolicy} onChange={(e) => { setConflictPolicy(e.target.value as ImportConflictView); setImportPreview(null); }}>
                  <option value="rename">Rename conflicting staff (inactive) &amp; version skills (draft)</option>
                  <option value="skip">Skip conflicting entries</option>
                  <option value="overwrite_draft">Keep existing active staff &amp; add new draft skill versions</option>
                </select>
              </label>
              <label>
                Company bundle JSON
                <textarea rows={5} value={bundleText} placeholder='{"format":"nexora-company-bundle-v1",...}' onChange={(e) => { setBundleText(e.target.value); setImportPreview(null); }} />
              </label>
              {importPreview ? (
                <div className="nx-soft">
                  <strong>Dry-run preview · {importPreview.sourceCompanyName} (zero secrets detected)</strong>
                  <PairLine label="Staff plan">{importPreview.staffPlan.map((p) => `${p.finalName} (${p.action})`).join(', ') || 'None'}</PairLine>
                  <PairLine label="Skills plan">{importPreview.skillPlan.map((k) => `${k.slug} (${k.action})`).join(', ') || 'None'}</PairLine>
                  <PairLine label="Import digest"><code>{short(importPreview.importDigest)}</code></PairLine>
                  {importPreview.warnings.map((w, i) => <small key={i}>{w}</small>)}
                  <div className="nx-actions">
                    <Button disabled={busy} onClick={() => setImportPreview(null)}>Cancel</Button>
                    <Button tone="solid" disabled={busy} onClick={applyCompanyImportAction}>Confirm &amp; import</Button>
                  </div>
                </div>
              ) : (
                <Button disabled={busy || !bundleText.trim()} onClick={previewCompanyImport}>
                  Preview dry-run import
                </Button>
              )}
            </div>
          </details>
        )}
      </details>

      {isOwner && (
        <details className="nx-panel">
          <summary>Import legacy phone notes (explicit preview)</summary>
          <p>
            Existing browser-only phone notes stay private on your device and are never uploaded automatically.
            Preview an exported Markdown task file (`nexora-task.md`) or `nexora:mobile:v1` JSON array with duplicate checking before importing.
          </p>
          <div className="nx-stack">
            <div className="nx-actions">
              <Button disabled={busy} onClick={loadBrowserPhoneNotesExplicitly}>
                Check local browser storage (opt-in)
              </Button>
              <label>
                Duplicates
                <select value={phoneConflict} onChange={(e) => { setPhoneConflict(e.target.value as 'skip' | 'rename'); setPhonePreview(null); }}>
                  <option value="skip">Skip duplicates</option>
                  <option value="rename">Import duplicate as renamed copy</option>
                </select>
              </label>
            </div>
            <label>
              Phone notes JSON or Markdown export
              <textarea rows={4} value={phoneText} placeholder="# Follow up with Dubai client&#10;&#10;Prepare AED quote..." onChange={(e) => { setPhoneText(e.target.value); setPhonePreview(null); }} />
            </label>
            {phonePreview ? (
              <div className="nx-soft">
                <strong>
                  Preview: {phonePreview.newCount} new · {phonePreview.duplicateCount} duplicate(s) of {phonePreview.total}
                </strong>
                {phonePreview.items.map((item) => (
                  <PairLine key={item.index} label={`${item.finalTitle} (${item.app})`}>
                    {item.action} · {short(item.sha256)}
                  </PairLine>
                ))}
                {phonePreview.warnings.map((w, i) => <small key={i}>{w}</small>)}
                <div className="nx-actions">
                  <Button disabled={busy} onClick={() => setPhonePreview(null)}>Back</Button>
                  <Button tone="solid" disabled={busy} onClick={applyPhoneNotes}>Confirm &amp; import notes</Button>
                </div>
              </div>
            ) : (
              <Button disabled={busy || !phoneText.trim()} onClick={previewPhoneNotes}>
                Preview phone notes
              </Button>
            )}
          </div>
        </details>
      )}

      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
