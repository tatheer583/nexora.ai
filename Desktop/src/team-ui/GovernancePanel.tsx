import React, { useEffect, useState } from 'react';
import type { BridgeStatusView, MorningDigestView, Summary, TeamClient } from '../shared/team';
import { aed, Button, message, PairLine } from './ui';
import { saveOutput } from './RunView';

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
  const [skillCount, setSkillCount] = useState<number>(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      client.request({ op: 'digest' }),
      client.request({ op: 'bridge-status' }),
      client.request({ op: 'skills' }),
    ])
      .then(([d, b, sk]) => {
        if (!alive) return;
        setDigest(d);
        setBridge(b);
        setSkillCount(sk.length);
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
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
      setNotice(`Exported secret-free bundle (SHA-256 ${bundle.bundleSha256.slice(0, 12)}). Zero secrets included.`);
    } catch (e) {
      setError(message(e));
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
        <summary>Paperclip bridge &amp; company portability</summary>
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
              </>
            )}
          </>
        )}
        <PairLine label="Versioned skills">{skillCount} stored (approved skills only enter task retrieval)</PairLine>
        <p>
          Company bundles export staff structure, routing policy, and approved skills with deterministic ID remapping on dry-run import.
          Secrets, API keys, tokens, and raw finance ledgers are never included.
        </p>
        {manage && (
          <div className="nx-actions">
            <Button icon="down" onClick={downloadCompanyBundle}>
              Export secret-free company bundle
            </Button>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </details>
    </div>
  );
}
