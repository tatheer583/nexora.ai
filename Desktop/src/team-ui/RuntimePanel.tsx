import React, { useEffect, useState } from 'react';
import type { RoutingBenchmarkView, RoutingPolicy, RuntimeCatalogView, Summary, TeamClient } from '../shared/team';
import { Button, message, PairLine } from './ui';
import type { Dispatch } from './RunView';

const POLICIES: Array<{ id: RoutingPolicy; label: string; note: string }> = [
  { id: 'balanced', label: 'Balanced', note: 'Weighs capability fit, verified pass rate, cost and latency.' },
  { id: 'quality', label: 'Quality first', note: 'Prioritizes task fit and verified success rate.' },
  { id: 'economy', label: 'Economy', note: 'Favors lowest confirmed cost after authorization and tool checks.' },
  { id: 'private_local', label: 'Private / Local only', note: 'Blocks all cloud models; allows local verified profiles only.' },
  { id: 'pinned', label: 'Pinned profile', note: 'Requires exact pinned profile; blocks rather than silently falling back.' },
];

export function RuntimePanel({
  state,
  client,
  manage,
  dispatch,
}: {
  state: Summary;
  client: TeamClient;
  manage: boolean;
  dispatch: Dispatch;
}) {
  const [catalog, setCatalog] = useState<RuntimeCatalogView[]>([]);
  const [bench, setBench] = useState<RoutingBenchmarkView | null>(null);
  const [error, setError] = useState('');
  const [loadingBench, setLoadingBench] = useState(false);

  useEffect(() => {
    let alive = true;
    client
      .request({ op: 'adapters' })
      .then((list) => {
        if (alive) setCatalog(list);
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [client, state.workspace, state.seq]);

  async function runBench() {
    setLoadingBench(true);
    setError('');
    try {
      setBench(await client.request({ op: 'benchmark' }));
    } catch (e) {
      setError(message(e));
    } finally {
      setLoadingBench(false);
    }
  }

  const p = state.policy;

  return (
    <div className="nx-stack">
      <section className="nx-panel">
        <div className="nx-row">
          <h3>Routing &amp; feature flags</h3>
          <small>{p.routingPolicy}</small>
        </div>
        <PairLine label="Routing policy">
          {manage ? (
            <select
              aria-label="Routing policy"
              value={p.routingPolicy}
              onChange={(e) => dispatch({ op: 'policy', patch: { routingPolicy: e.target.value as RoutingPolicy } })}
            >
              {POLICIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          ) : (
            p.routingPolicy
          )}
        </PairLine>
        <PairLine label="Verified-run learning">
          {p.routingLearning ? 'Opt-in active (min 5 verified samples)' : 'Off (prior fit only)'}
        </PairLine>
        <PairLine label="Provider writes">{p.providerWrites ? 'Opt-in enabled' : 'Off (default safe)'}</PairLine>
        <PairLine label="Remote web access">{p.remoteAccess ? 'Opt-in enabled' : 'Off (loopback 127.0.0.1 only)'}</PairLine>
        <PairLine label="Paperclip bridge">{p.paperclip ? 'Opt-in enabled' : 'Off (standalone mode)'}</PairLine>
        <PairLine label="Experimental adapters">{p.experimental ? 'Opt-in enabled' : 'Off'}</PairLine>
        {manage && (
          <div className="nx-actions">
            <Button onClick={() => dispatch({ op: 'policy', patch: { routingLearning: !p.routingLearning } })}>
              {p.routingLearning ? 'Disable history learning' : 'Enable verified-run learning'}
            </Button>
            <Button onClick={() => dispatch({ op: 'policy', patch: { paperclip: !p.paperclip } })}>
              {p.paperclip ? 'Disable Paperclip bridge' : 'Enable Paperclip bridge'}
            </Button>
            <Button onClick={runBench} disabled={loadingBench}>
              {loadingBench ? 'Measuring…' : 'Run fixture routing benchmark'}
            </Button>
          </div>
        )}
        {bench && (
          <details className="nx-fold" open>
            <summary>
              Local fixture benchmark ({bench.sampleSize} tasks · {bench.environment})
            </summary>
            <PairLine label="Baseline static pass rate">
              {Math.round(bench.baseline.acceptancePassRate * 100)}% · {bench.baseline.tokensPerAcceptedResult} tok/accepted ·{' '}
              {bench.baseline.invalidEvidenceCount} invalid
            </PairLine>
            <PairLine label="Intelligent routing pass rate">
              {Math.round(bench.intelligent.acceptancePassRate * 100)}% · {bench.intelligent.tokensPerAcceptedResult} tok/accepted ·{' '}
              {bench.intelligent.invalidEvidenceCount} invalid
            </PairLine>
            <p>{bench.recommendation}</p>
            <small>Deterministic local fixture measurements only — never live provider claims.</small>
          </details>
        )}
      </section>

      <details className="nx-panel">
        <summary>Runtime &amp; adapter catalog ({catalog.length})</summary>
        <p>
          Verification strictly separates installed, signed in, listed model, inference verified, tooling verified and file-write verified.
          Model listing alone never authorizes execution or file edits.
        </p>
        {catalog.map((item) => (
          <details key={item.id} className="nx-fold">
            <summary>
              {item.name} · {item.support} · {item.verification}
            </summary>
            <PairLine label="Category">{item.category}</PairLine>
            <PairLine label="Capabilities">
              {item.capabilities.canInfer ? 'Inference' : 'Deterministic'} ·{' '}
              {item.capabilities.canEditFiles ? 'Can edit files (grant required)' : 'No direct file edits'} ·{' '}
              {item.capabilities.localOnly ? 'Local only' : 'External/Cloud'}
            </PairLine>
            <PairLine label="Instances">{item.instances.join(', ')}</PairLine>
            <PairLine label="Auth">{item.authSummary}</PairLine>
            <PairLine label="Billing">{item.billingPolicy}</PairLine>
            {item.limitations.map((lim, idx) => (
              <small key={idx}>{lim}</small>
            ))}
          </details>
        ))}
        {error && <p role="alert">{error}</p>}
      </details>
    </div>
  );
}
