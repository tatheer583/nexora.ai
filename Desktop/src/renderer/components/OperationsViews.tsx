import { supportsProvider, needsProviderKey, selectableProfile } from '../../shared/communityStatus';
import React, { useEffect, useState } from 'react';
import { formatUsdExact, isValidTimeZone, type UsageSummaryReport } from '../../shared/accounting';
import {
  ALL_TOOLS,
  type ConnectionChecks,
  type ConnectorId,
  type EmployeeProfile,
  type QuotaSnapshot,
  type UserModelAuthMode,
  type UserModelProfile,
  type WorkspaceRecord,
} from '../../shared/types';
import { statusPillClass } from './PrimaryViews';

// ==================== 4. EMPLOYEE STUDIO ====================
export const EmployeesView: React.FC<{
  employees: EmployeeProfile[];
  onCreate: (input: Record<string, unknown>) => Promise<EmployeeProfile>;
  onCreateFromText: (prompt: string) => Promise<EmployeeProfile>;
  onUpdate: (id: string, patch: Partial<EmployeeProfile>, note: string) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
  onRollback: (id: string, version: number) => Promise<void>;
}> = ({ employees, onCreate, onCreateFromText, onUpdate, onDuplicate, onRevoke, onRollback }) => {
  const [selectedId, setSelectedId] = useState<string>(employees[0]?.id || '');
  const [plainText, setPlainText] = useState('');
  const [newName, setNewName] = useState('');
  const [newRoleLabel, setNewRoleLabel] = useState('Specialist');
  const [instructions, setInstructions] = useState('');
  const [newResp, setNewResp] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const active = employees.find((e) => e.id === selectedId) || employees[0] || null;
  const activeCount = employees.filter((e) => e.active && !e.revoked).length;

  const runEmployeeAction = async (fn: () => Promise<void>, okMessage: string, failMessage: string) => {
    if (busy) return;
    setBusy(true);
    setMsg('');
    setErrMsg('');
    try {
      await fn();
      setMsg(okMessage);
    } catch (err) {
      setErrMsg(String((err as Error)?.message || failMessage));
    } finally {
      setBusy(false);
    }
  };

  const toggleTool = async (emp: EmployeeProfile, tool: string) => {
    const nextTools = emp.allowedTools.includes(tool)
      ? emp.allowedTools.filter((t) => t !== tool)
      : [...emp.allowedTools, tool];
    await runEmployeeAction(
      () => onUpdate(emp.id, { allowedTools: nextTools }, `Updated tools (${tool})`),
      `Updated ${emp.name} (v${emp.version + 1}).`,
      `Could not update tools for ${emp.name}.`,
    );
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">AI Employee Studio ({activeCount} active / {employees.length} profiles)</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            New employees start inactive with minimal permissions. A custom role label never grants permissions beyond explicit system role and checked tools.
          </p>
        </div>
      </div>

      {errMsg && <div role="alert" className="banner banner-danger">{errMsg}</div>}
      {msg && <div role="status" className="banner banner-ok">{msg}</div>}

      <div className="grid-2">
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 8 }}>Create Employee from Plain Language</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              aria-label="Plain-language employee brief"
              className="input"
              placeholder='e.g. Create an employee called "UAE Booking Scout" to verify Dubai restaurant RFPs'
              value={plainText}
              onChange={(e) => setPlainText(e.target.value)}
            />
            <button
              className="btn btn-primary"
              disabled={busy || !plainText.trim()}
              onClick={() =>
                void runEmployeeAction(
                  async () => {
                    setSelectedId((await onCreateFromText(plainText.trim())).id);
                    setPlainText('');
                  },
                  'Created inactive employee profile from plain-language brief. Review permissions before activating.',
                  'Could not create employee from brief.',
                )
              }
            >
              Create
            </button>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 8 }}>Create a custom agent</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input aria-label="Employee name" className="input" style={{ flex: '1 1 120px' }} placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input aria-label="Display role label" className="input" style={{ flex: '1 1 120px' }} placeholder="Display Role Label" value={newRoleLabel} onChange={(e) => setNewRoleLabel(e.target.value)} />
            <input aria-label="Employee responsibilities" className="input" style={{ flex: '1 1 150px' }} placeholder="Responsibilities" value={newResp} onChange={(e) => setNewResp(e.target.value)} />
            <textarea aria-label="Agent instructions" className="textarea" rows={3} maxLength={4000}
              placeholder="Instructions · How should this agent work?" value={instructions}
              onChange={e => setInstructions(e.target.value)} />
            <button
              className="btn btn-primary"
              disabled={busy || !newName.trim()}
              onClick={() =>
                void runEmployeeAction(
                  async () => {
                    const agent = await onCreate({
                      name: newName.trim(),
                      roleLabel: newRoleLabel.trim() || 'Specialist',
                      systemRole: 'member',
                      responsibilities: newResp.trim() || 'Scoped assistant',
                      instructions: instructions.trim() || 'Wait for owner approval before external actions.',
                      allowedTools: ['research.verify_evidence'],
                      active: false,
                    });
                    setSelectedId(agent.id);
                    setInstructions('');
                    setNewName('');
                    setNewResp('');
                  },
                  'Created an inactive agent. Review permissions, activate it, then choose it with /agent in Chat.',
                  'Could not create employee profile.',
                )
              }
            >
              Add
            </button>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 8 }}>Employee Roster</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Name</th><th>System Role</th><th>Tools</th><th>Status</th></tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr
                    key={e.id}
                    style={{ background: e.id === active?.id ? 'var(--surface-2)' : 'transparent' }}
                  >
                    <td>
                      <button
                        type="button"
                        aria-pressed={e.id === active?.id}
                        onClick={() => {
                          setSelectedId(e.id);
                          setConfirmRevokeId(null);
                        }}
                        style={{
                          background: 'none',
                          border: 0,
                          padding: 0,
                          margin: 0,
                          color: 'inherit',
                          font: 'inherit',
                          textAlign: 'left',
                          cursor: 'pointer',
                          width: '100%',
                        }}
                      >
                        <strong>{e.name}</strong>
                        <div className="muted">{e.roleLabel} · v{e.version}</div>
                      </button>
                    </td>
                    <td className="mono">{e.systemRole}</td>
                    <td className="mono">{e.allowedTools.length}</td>
                    <td>
                      <span className={`pill ${e.revoked ? 'pill-danger' : e.active ? 'pill-ok' : 'pill-warn'}`}>
                        {e.revoked ? 'revoked' : e.active ? 'active' : 'inactive'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {active && (
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">{active.name} (v{active.version})</h3>
                <div className="muted">System Role: <span className="mono">{active.systemRole}</span> · Label: {active.roleLabel}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={busy || active.revoked}
                  onClick={() =>
                    void runEmployeeAction(
                      () => onUpdate(active.id, { active: !active.active }, active.active ? 'Paused by owner' : 'Activated by owner'),
                      active.active ? `Paused ${active.name}.` : `Activated ${active.name}.`,
                      `Could not change status for ${active.name}.`,
                    )
                  }
                >
                  {active.active ? 'Pause' : 'Activate'}
                </button>
                <button
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void runEmployeeAction(
                      () => onDuplicate(active.id),
                      `Duplicated ${active.name} as an inactive copy.`,
                      `Could not duplicate ${active.name}.`,
                    )
                  }
                >
                  Duplicate
                </button>
                {active.version > 1 && (
                  <button
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void runEmployeeAction(
                        () => onRollback(active.id, active.version - 1),
                        `Rolled back ${active.name} to v${active.version - 1}.`,
                        `Could not roll back ${active.name}.`,
                      )
                    }
                  >
                    Rollback to v{active.version - 1}
                  </button>
                )}
                {confirmRevokeId === active.id ? (
                  <>
                    <button
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() =>
                        void runEmployeeAction(
                          async () => {
                            await onRevoke(active.id);
                            setConfirmRevokeId(null);
                          },
                          `Revoked ${active.name} immediately.`,
                          `Could not revoke ${active.name}.`,
                        )
                      }
                    >
                      Confirm Revoke
                    </button>
                    <button className="btn btn-sm" disabled={busy} onClick={() => setConfirmRevokeId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={busy || active.revoked}
                    onClick={() => setConfirmRevokeId(active.id)}
                  >
                    Revoke Now
                  </button>
                )}
              </div>
            </div>

            <p style={{ marginTop: 0 }}><strong>Responsibilities:</strong> {active.responsibilities}</p>
            <p className="muted"><strong>Instructions:</strong> {active.instructions}</p>

            <div style={{ marginTop: 10 }}>
              <strong style={{ fontSize: 12.5 }}>Allowed Tools (checked live before every step):</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {ALL_TOOLS.map((tool) => {
                  const has = active.allowedTools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      aria-pressed={has}
                      disabled={busy || active.revoked}
                      className={`btn btn-sm ${has ? 'btn-primary' : ''}`}
                      onClick={() => void toggleTool(active, tool)}
                    >
                      {has ? '✓ ' : '+ '}{tool}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ==================== 5. USAGE & QUOTAS DASHBOARD ====================
type UsageDashboard = UsageSummaryReport & { dailyTrend: Array<{ date: string; tokens: number }>; quotas: QuotaSnapshot[] };

export const UsageView: React.FC<{
  workspace: WorkspaceRecord;
  summary: UsageDashboard | null;
  range: 'today' | '7d' | '30d' | 'all';
  onChangeRange: (r: 'today' | '7d' | '30d' | 'all') => void;
  onLoadFixture: () => Promise<UsageDashboard>;
  onImportT3Json: (raw: string) => Promise<{ inserted: number; duplicates: number }>;
  onExportCsv: () => Promise<{ savedPath: string | null }>;
}> = ({ workspace, summary: saved, range, onChangeRange, onLoadFixture, onImportT3Json, onExportCsv }) => {
  const [t3Json, setT3Json] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState<UsageDashboard | null>(null);
  const summary = sample ?? saved;
  const showResult = async (action: () => Promise<string>, failure: string) => {
    setBusy(true);
    setError('');
    setMsg('');
    try { setMsg(await action()); }
    catch { setError(failure); }
    finally { setBusy(false); }
  };

  const maxTrend = Math.max(1, ...(summary?.dailyTrend.map((d) => d.tokens) ?? [1]));

  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">Token Consumption, Costs & Quota Monitor</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            Nexora runs ({isValidTimeZone(workspace.timezone) ? workspace.timezone : 'UTC'} dates) and Provider totals (UTC account aggregates) are strictly separated and never added together.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['today', '7d', '30d', 'all'] as const).map((r) => (
            <button key={r} disabled={busy || !!sample} className={`btn btn-sm ${!sample && range === r ? 'btn-primary' : ''}`} onClick={() => onChangeRange(r)}>
              {r.toUpperCase()}
            </button>
          ))}
          <button className="btn btn-sm" disabled={busy} onClick={() => void showResult(async () => {
            setSample(sample ? null : await onLoadFixture());
            return '';
          }, 'Could not open the usage example.')}>
            {sample ? 'Back to workspace usage' : 'Preview sample usage'}
          </button>
          <button
            className="btn btn-sm"
            disabled={busy || !!sample}
            onClick={() => void showResult(async () => {
              const { savedPath } = await onExportCsv();
              return savedPath ? `Saved CSV to ${savedPath}` : 'Export cancelled.';
            }, 'Could not save the CSV. Choose a new file name in a writable folder.')}
          >
            Export CSV
          </button>
        </div>
      </div>

      {error && <div role="alert" className="banner banner-danger">{error}</div>}
      {msg && <div role="status" className="banner banner-ok">{msg}</div>}
      {sample && <div role="status" className="banner banner-warn">Sample data only. Your usage and budgets are unchanged.</div>}

      {summary && (
        <>
          <div className="banner banner-ok">
            <span><strong>Top Usage Answer:</strong> {summary.nexoraRuns.topModelAnswer}</span>
            <span className="pill pill-info">
              Coverage: {summary.nexoraRuns.meteredRequests}/{summary.nexoraRuns.totalRequests} metered · {summary.nexoraRuns.unmeteredRequests} unmetered · {summary.nexoraRuns.unpricedRequests} unpriced
            </span>
          </div>

          <div className="grid-4" style={{ marginBottom: 14 }}>
            <div className="stat-card">
              <div className="muted">Nexora Known Tokens</div>
              <div className="stat-val">{summary.nexoraRuns.knownTokens.toLocaleString('en-US')}</div>
              <div className="muted mono">Attributable runs only</div>
            </div>
            <div className="stat-card">
              <div className="muted">Unmetered Requests</div>
              <div className="stat-val">{summary.nexoraRuns.unmeteredRequests} / {summary.nexoraRuns.totalRequests}</div>
              <div className="muted mono">Missing counts stay null</div>
            </div>
            <div className="stat-card">
              <div className="muted">Provider Totals (Separate)</div>
              <div className="stat-val">
                {summary.providerTotals.bySourceAndModel.reduce((s, x) => s + x.knownTokens, 0).toLocaleString('en-US')}
              </div>
              <div className="muted mono">UTC account-wide aggregates</div>
            </div>
            <div className="stat-card">
              <div className="muted">Colab Hardware Runtime</div>
              <div className="stat-val">{summary.colabRuntime.totalMinutes} min</div>
              <div className="muted mono">Never counted as tokens</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 8 }}>View 1 — Nexora Runs (By Model)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Model</th><th>Known Tokens</th><th>Requests</th><th>Est. / Actual Cost</th><th>Basis</th></tr>
                  </thead>
                  <tbody>
                    {summary.nexoraRuns.byModel.length === 0 && (
                      <tr><td colSpan={5} className="muted">No Nexora run readings recorded in this window.</td></tr>
                    )}
                    {summary.nexoraRuns.byModel.map((m) => (
                      <tr key={m.model}>
                        <td><strong>{m.model}</strong></td>
                        <td className="mono">{m.knownTokens !== null ? m.knownTokens.toLocaleString('en-US') : 'Unknown'}</td>
                        <td className="mono">{m.requestCount} ({m.unmeteredCount} unmetered)</td>
                        <td className="mono">
                          {m.actualChargeUsd != null
                            ? `${formatUsdExact(m.actualChargeUsd)} (actual)`
                            : m.estimatedCostUsd != null
                              ? `${formatUsdExact(m.estimatedCostUsd)} (est)`
                              : 'Unknown'}
                        </td>
                        <td className="muted mono">{m.basisSummary.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 8 }}>View 2 — Provider Totals (Separate UTC Reports)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Source</th><th>Model</th><th>UTC Date</th><th>Total Tokens</th></tr>
                  </thead>
                  <tbody>
                    {summary.providerTotals.bySourceAndModel.length === 0 && (
                      <tr><td colSpan={4} className="muted">No provider-wide UTC reports imported yet.</td></tr>
                    )}
                    {summary.providerTotals.bySourceAndModel.map((p, idx) => (
                      <tr key={idx}>
                        <td><strong>{p.source}</strong></td>
                        <td className="mono">{p.model}</td>
                        <td className="mono">{p.utcDate}</td>
                        <td className="mono">{p.knownTokens.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 12 }}>
                <label className="muted" style={{ display: 'block', marginBottom: 4 }}>Import T3 UTC Usage JSON Report:</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input mono"
                    placeholder='{"utcDate":"2026-12-24","models":[{"model":"gemini-4-neon","totalTokens":9000}]}'
                    value={t3Json}
                    onChange={(e) => setT3Json(e.target.value)}
                  />
                  <button
                    className="btn btn-sm"
                    disabled={!t3Json.trim() || busy || !!sample}
                    onClick={() => void showResult(async () => {
                      const { inserted, duplicates } = await onImportT3Json(t3Json);
                      setT3Json('');
                      return `Provider totals updated. Added ${inserted} entries and skipped ${duplicates} duplicates.`;
                    }, 'Could not import the report. Check the JSON, UTC date and whole token counts.')}
                  >
                    Import
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 8 }}>Daily Token Trend ({sample ? 'Sample' : isValidTimeZone(workspace.timezone) ? workspace.timezone : 'UTC'})</h3>
              {summary.dailyTrend.length === 0 ? (
                <p className="muted">No metered daily points yet.</p>
              ) : (
                <svg viewBox="0 0 420 120" style={{ width: '100%', height: 120 }}>
                  {summary.dailyTrend.map((d, i) => {
                    const slot = Math.min(62, 388 / summary.dailyTrend.length);
                    const barW = slot * 0.72;
                    const h = Math.max(6, Math.round((d.tokens / maxTrend) * 82));
                    const x = 16 + i * slot;
                    const showLabel = i % Math.ceil(summary.dailyTrend.length / 7) === 0;
                    return (
                      <g key={d.date}>
                        <title>{d.date} · {d.tokens} tokens</title>
                        <rect x={x} y={96 - h} width={barW} height={h} rx={4} fill="var(--accent)" />
                        {showLabel && <text x={x + barW / 2} y={112} textAnchor="middle" fontSize="9" fill="var(--muted)">{d.date.slice(5)}</text>}
                        {slot >= 42 && <text x={x + barW / 2} y={90 - h} textAnchor="middle" fontSize="9" fill="var(--text)">{d.tokens}</text>}
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>

            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 8 }}>Provider Quota Snapshots (Never Converted to Tokens)</h3>
              {summary.quotas.length === 0 ? (
                <p className="muted">No quota snapshots. External provider checks are on hold in this preview.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {summary.quotas.map((q) => (
                    <div key={q.id} className="stat-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{q.provider} · {q.pool}</strong>
                        <span className={`pill ${statusPillClass(q.status)}`}>{q.status}</span>
                      </div>
                      <div className="mono" style={{ marginTop: 4 }}>
                        Remaining: {q.remainingUnits != null ? `${q.remainingUnits}%` : 'Unknown'} · Reset: {q.resetAt || 'Unreported'}
                      </div>
                      <div className="muted mono">As of: {q.asOf.slice(0, 19)} · {q.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// ==================== 6. CONNECTIONS: DYNAMIC AI MODELS & GOOGLE COLAB HEAVY-TASK HUB ====================
interface ProviderTemplate {
  id: string;
  title: string;
  connector: ConnectorId;
  authMode: UserModelAuthMode;
  defaultLabel: string;
  defaultModel: string;
  suggestedModels: string[];
  defaultBaseUrl: string;
  needsBaseUrl: boolean;
  docsUrl: string;
}

const PROVIDER_TEMPLATES: ProviderTemplate[] = [
  {
    id: 'claude_code',
    title: 'Claude Code',
    connector: 'claude_code',
    authMode: 'cli_login',
    defaultLabel: 'Claude Code',
    defaultModel: 'default',
    suggestedModels: ['default', 'sonnet', 'opus', 'haiku'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://docs.anthropic.com/en/docs/claude-code',
  },
  {
    id: 'codex_cli',
    title: 'OpenAI Codex',
    connector: 'codex_cli',
    authMode: 'cli_login',
    defaultLabel: 'OpenAI Codex',
    defaultModel: 'default',
    suggestedModels: ['default'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://github.com/openai/codex',
  },
  {
    id: 'gemini_api',
    title: 'Google Gemini',
    connector: 'gemini_api',
    authMode: 'api_key',
    defaultLabel: 'Gemini Flash',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openai_api',
    title: 'OpenAI API',
    connector: 'openai_api',
    authMode: 'api_key',
    defaultLabel: 'OpenAI GPT',
    defaultModel: 'gpt-4.1-mini',
    suggestedModels: ['gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'anthropic_api',
    title: 'Anthropic API',
    connector: 'anthropic_api',
    authMode: 'api_key',
    defaultLabel: 'Claude API',
    defaultModel: 'claude-sonnet-4-5',
    suggestedModels: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://console.anthropic.com/',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    connector: 'openai_compatible',
    authMode: 'api_key',
    defaultLabel: 'OpenRouter',
    defaultModel: 'deepseek/deepseek-chat',
    suggestedModels: ['deepseek/deepseek-chat', 'openai/gpt-4.1-mini', 'meta-llama/llama-3.3-70b-instruct', 'nvidia/nemotron-3.5-lightning:free', 'z-ai/glm-5.3:free'],
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    needsBaseUrl: true,
    docsUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'groq',
    title: 'Groq',
    connector: 'openai_compatible',
    authMode: 'api_key',
    defaultLabel: 'Groq Fast',
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: ['llama-3.3-70b-versatile', 'qwen-qwq-32b'],
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    needsBaseUrl: true,
    docsUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'deepseek',
    title: 'DeepSeek',
    connector: 'openai_compatible',
    authMode: 'api_key',
    defaultLabel: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    needsBaseUrl: true,
    docsUrl: 'https://platform.deepseek.com/',
  },
  {
    id: 'local_ollama',
    title: 'Local Ollama',
    connector: 'local_ollama',
    authMode: 'local',
    defaultLabel: 'Local Ollama',
    defaultModel: 'qwen2.5:7b',
    suggestedModels: ['qwen2.5:7b', 'llama3.2:latest', 'deepseek-r1:8b'],
    defaultBaseUrl: 'http://127.0.0.1:11434',
    needsBaseUrl: true,
    docsUrl: 'https://ollama.com/download',
  },
  {
    id: 't3',
    title: 'T3 Code MCP',
    connector: 't3',
    authMode: 'mcp',
    defaultLabel: 'T3 Code',
    defaultModel: 'gemini-4-neon',
    suggestedModels: ['gemini-4-neon', 'claude-sonnet-4-5'],
    defaultBaseUrl: 'http://127.0.0.1:3773/mcp',
    needsBaseUrl: true,
    docsUrl: 'https://t3.codes/',
  },
  {
    id: 'antigravity',
    title: 'Antigravity',
    connector: 'antigravity',
    authMode: 'cli_login',
    defaultLabel: 'Antigravity',
    defaultModel: 'gemini-4-neon',
    suggestedModels: ['gemini-4-neon'],
    defaultBaseUrl: '',
    needsBaseUrl: false,
    docsUrl: 'https://antigravity.google/docs/cli/acp/',
  },
  {
    id: 'custom_openai',
    title: 'Custom Endpoint',
    connector: 'openai_compatible',
    authMode: 'api_key',
    defaultLabel: 'Custom AI',
    defaultModel: 'my-model',
    suggestedModels: [],
    defaultBaseUrl: 'https://',
    needsBaseUrl: true,
    docsUrl: 'https://openrouter.ai/docs',
  },
];

export const ConnectionsView: React.FC<{
  workspace: WorkspaceRecord;
  userModels: UserModelProfile[];
  colabJobs: Array<{ jobId: string; title: string; status: string; runtimePreference: string; createdAt: string; importedAt: string | null }>;
  osEncryptionAvailable: boolean;
  initialTab?: 'models' | 'colab';
  initialColabObjective?: string;
  onRefresh: () => Promise<void>;
  onSaveModel: (input: {
    id?: string;
    label: string;
    connector: ConnectorId;
    modelId: string;
    baseUrl?: string;
    apiKey?: string;
    authMode?: UserModelAuthMode;
    enabled?: boolean;
    isDefault?: boolean;
    notes?: string;
  }) => Promise<void>;
  onToggleModel: (id: string, enabled: boolean) => Promise<void>;
  onRemoveModel: (id: string) => Promise<void>;
  onTestModel: (id: string) => Promise<ConnectionChecks>;
  onDiscoverOllama?: (baseUrl: string) => Promise<ConnectionChecks>;
  onUpdateWorkspace: (patch: Partial<WorkspaceRecord>) => Promise<void>;
  onExportColabJob: (title: string, objective: string, runtime: 'cpu' | 't4' | 'l4') => Promise<string>;
  onImportColabResult: (rawJson: string) => Promise<{ accepted: boolean; reason: string }>;
  onOpenExternal: (url: string) => void;
}> = ({
  workspace,
  userModels,
  colabJobs,
  osEncryptionAvailable,
  initialTab = 'models',
  initialColabObjective = '',
  onRefresh,
  onSaveModel,
  onToggleModel,
  onRemoveModel,
  onTestModel,
  onDiscoverOllama,
  onUpdateWorkspace,
  onExportColabJob,
  onImportColabResult,
  onOpenExternal,
}) => {
  const [activeTab, setActiveTab] = useState<'models' | 'colab'>(initialTab);
  const [editing, setEditing] = useState<{id:string; value:string; key?:string} | null>(null);
  const [selectedTplId, setSelectedTplId] = useState<string>('local_ollama');
  const tpl = PROVIDER_TEMPLATES.find((t) => t.id === selectedTplId) || PROVIDER_TEMPLATES[0];
  const isSelectedHeld = !supportsProvider(tpl.connector);
  const local = tpl.connector === 'local_ollama';
  const [apiKey, setApiKey] = useState('');

  const [label, setLabel] = useState(tpl.defaultLabel);
  const [modelId, setModelId] = useState('');
  const [baseUrl, setBaseUrl] = useState(tpl.defaultBaseUrl);
  const [signingIn, setSigningIn] = useState(false);
  const [accountStatus, setAccountStatus] = useState('');
  const signIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setAccountStatus('Checking Codex. Finish sign-in in your browser if prompted.');
    try {
      const result = await window.nexora.models.signIn('codex_cli');
      setAccountStatus(result.message);
    } catch {
      setAccountStatus('Unable to start Codex. Check the CLI installation.');
    } finally {
      setSigningIn(false);
    }
  };
  useEffect(() => {
    if (signingIn) return () => { void window.nexora.models.cancelSignIn().catch(() => {}); };
  }, [signingIn]);

  const [makeDefault, setMakeDefault] = useState(() => !userModels.some(m => m.isDefault && m.enabled && m.connector === 'local_ollama'));
  const [busy, setBusy] = useState(false);
  const [scanningOllama, setScanningOllama] = useState(false);
  const [discoveredOllama, setDiscoveredOllama] = useState<string[]>([]);
  const [testedModels, setTestedModels] = useState<Record<string, string[]>>({});
  const [modelFilter, setModelFilter] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  // Local file exchange only. A new visit must not reuse a previous chat's text.
  const [colabEmail, setColabEmail] = useState(workspace.colabAccountEmail || '');
  const [colabDefaultRuntime, setColabDefaultRuntime] = useState<'cpu' | 't4' | 'l4'>(workspace.colabDefaultRuntime || 'cpu');
  const [colabTitle, setColabTitle] = useState('');
  const [colabObj, setColabObj] = useState(initialColabObjective);
  const [colabRuntime, setColabRuntime] = useState<'cpu' | 't4' | 'l4'>(workspace.colabDefaultRuntime || 'cpu');
  const [exportingJob, setExportingJob] = useState(false);
  const [colabResultText, setColabResultText] = useState('');
  const [importingJob, setImportingJob] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const pickTemplate = (next: ProviderTemplate) => {
    setApiKey('');
    setAccountStatus('');
    setSelectedTplId(next.id);
    setLabel(next.defaultLabel);
    setModelId(next.connector === 'local_ollama' ? '' : next.defaultModel);
    setBaseUrl(next.defaultBaseUrl);
  };

  const handleAddModel = async () => {
    if (!modelId.trim()) return;
    setBusy(true);
    setFeedback('');
    try {
      await onSaveModel({
        label: label.trim() || tpl.defaultLabel,
        connector: tpl.connector,
        modelId: modelId.trim(),
        baseUrl: tpl.needsBaseUrl ? baseUrl.trim() : '',
        authMode: tpl.authMode,
        enabled: true,
        apiKey: tpl.authMode === 'api_key' ? apiKey.trim() || undefined : undefined,
        isDefault: makeDefault && local,
      });
      setApiKey('');
      if (local) setMakeDefault(false);
      setFeedback(isSelectedHeld ? 'Saved a reference profile only.'
        : local ? 'Saved the local profile. Use Test to check your loopback server.'
        : 'Profile saved. Check access with Test, then choose it using /model in Chat.');
    } catch (err) {
      setFeedback(`Could not save model: ${String((err as Error).message || err)}`);
    } finally {
      setBusy(false);
    }
  };


  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">AI Models & Google Colab</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            {osEncryptionAvailable ? 'OS-protected key storage available.' : 'Session only. Keys expire when the app closes.'} Removing a profile does not sign out or revoke provider access.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${activeTab === 'models' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('models')}
          >
            AI Models ({userModels.length})
          </button>
          <button
            className={`btn btn-sm ${activeTab === 'colab' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('colab')}
          >
            Colab JSON
          </button>
          <button className="btn btn-sm" onClick={() => void onRefresh().catch(() => setFeedback('Could not refresh the saved profiles.'))}>
            ↻ Refresh
          </button>
        </div>
      </div>

      {activeTab === 'models' && (!local || userModels.some(m => supportsProvider(m.connector) && m.connector !== 'local_ollama')) && (
        <div className="card" style={{ marginBottom: 12 }}>
          <label>
            <input type="checkbox" checked={!workspace.strictCostMode} disabled={busy || workspace.role !== 'owner'}
              onChange={async event => {
                const strictCostMode = !event.target.checked;
                setBusy(true);
                try { await onUpdateWorkspace({ strictCostMode }); }
                catch { setFeedback('Could not update provider permissions.'); }
                finally { setBusy(false); }
              }} /> Allow requests to external models (unknown provider costs)
          </label>
          <p className="muted">Off by default. Enabling this disables strict cost mode. Provider charges may exceed budgets. You must confirm each send or workflow run.</p>
        </div>
      )}
      {feedback && <div className="banner" role="status"><span>{feedback}</span><button className="btn btn-sm" onClick={() => setFeedback('')}>Dismiss</button></div>}

      {activeTab === 'models' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">{isSelectedHeld ? 'Save profile details' : local ? 'Add a local model' : 'Connect a model'}</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  {isSelectedHeld ? 'Save a name and model ID for reference. No API key is needed.'
                    : !local ? 'Enter the model ID from your provider. Suggestions depend on account access.'
                    : 'Enter an installed Ollama model, then use Test. A saved profile does not prove the model is running.'}
                </p>
              </div>
              <button className="btn btn-sm" onClick={() => onOpenExternal(tpl.docsUrl)}>
                Official Setup ↗
              </button>
            </div>

            <div className="field">
              <label htmlFor="provider-type">Provider</label>
              <select className="select" id="provider-type" disabled={signingIn} value={selectedTplId}
                onChange={event => {
                  const next = PROVIDER_TEMPLATES.find(item => item.id === event.target.value);
                  if (next) {
                    setFeedback('');
                    pickTemplate(next);
                  }
                }}>
                {PROVIDER_TEMPLATES.map(t => (
                  <option key={t.id} value={t.id}>{t.title}{!supportsProvider(t.connector) ? ' (HOLD)' : ''}</option>
                ))}
              </select>
            </div>
            {tpl.connector === 'codex_cli' ? (
              <div>
                <div className="banner banner-warn">Codex · Uses your ChatGPT account and its usage limits.</div>
                <p className="muted">Uses the installed Codex CLI and your browser. Codex manages the account on this device.</p>
                {signingIn ? (
                  <button type="button" className="btn" onClick={() => void window.nexora.models.cancelSignIn().catch(() => setAccountStatus('Could not cancel. Sign-in will time out.'))}>Cancel sign-in</button>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={() => void signIn()}>Sign in with ChatGPT</button>
                )}
                <p role="status" className="muted">{accountStatus}</p>
              </div>
            ) : isSelectedHeld ? (
              <div className="banner banner-warn">
                <span><strong>On HOLD in Community Preview.</strong> {tpl.title} cannot run here.</span>
                {tpl.connector === 'claude_code' && <button type="button" className="btn" onClick={() => pickTemplate(PROVIDER_TEMPLATES.find(t => t.connector === 'anthropic_api')!)}>Use Claude with an Anthropic API key</button>}
              </div>
            ) : !local ? (
              <div className="field">
                <label htmlFor="provider-key">API key {needsProviderKey(tpl.connector, baseUrl) ? '(required)' : '(optional for loopback)'}</label>
                <input type="password" id="provider-key" className="input" value={apiKey} autoComplete="off"
                  spellCheck={false} onChange={event => setApiKey(event.target.value)} />
                <small className="muted">Test sends the key to the selected provider to check available models. No inference during Test.</small>
              </div>
            ) : (
              <div className="banner">
                <span>Only local addresses are supported. Run Ollama with <code>OLLAMA_NO_CLOUD=1</code>. Tasks may use recent messages and workspace context. Local runtime behavior is uncertified.</span>
              </div>
            )}

            <div className="grid-2">
              <div className="field">
                <label htmlFor="profile-name">Display name</label>
                <input id="profile-name" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={tpl.defaultLabel} />
              </div>
              <div className="field">
                <label htmlFor="profile-model">Model ID</label>
                <input id="profile-model" className="input mono" value={modelId} onChange={(e) => setModelId(e.target.value)} placeholder="Type any model ID or choose a suggestion" />
              </div>
            </div>

            {tpl.suggestedModels.length > 0 && (
              <div className="tag-strip">
                {tpl.suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="tag-chip"
                    style={{ cursor: 'pointer', color: modelId === m ? 'var(--text)' : undefined, borderColor: modelId === m ? 'var(--accent)' : undefined }}
                    onClick={() => setModelId(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            {tpl.needsBaseUrl && (
              <div className="field">
                <label htmlFor="profile-server">{!local ? 'Base URL (no credentials)' : 'Local server address'}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="profile-server"
                    className="input mono"
                    value={baseUrl}
                    onChange={(e) => {
                      setApiKey('');
                      setBaseUrl(e.target.value);
                      setDiscoveredOllama([]);
                    }}
                    placeholder={tpl.defaultBaseUrl}
                  />
                  {local && onDiscoverOllama && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={scanningOllama || busy}
                      onClick={async () => {
                        setScanningOllama(true);
                        setFeedback('');
                        try {
                          const res = await onDiscoverOllama(baseUrl.trim() || 'http://127.0.0.1:11434');
                          const found = (res.models || []).map((m) => m.id);
                          setDiscoveredOllama(found);
                          setFeedback(
                            found.length > 0
                              ? `Found ${found.length} local Ollama model(s). Select one below, then click Add model.`
                              : res.detail || 'No local Ollama models detected on that loopback address.',
                          );
                        } catch (err) {
                          setDiscoveredOllama([]);
                          setFeedback(String((err as Error)?.message || 'Could not scan local Ollama.'));
                        } finally {
                          setScanningOllama(false);
                        }
                      }}
                    >
                      {scanningOllama ? 'Scanning…' : 'Scan Local Ollama'}
                    </button>
                  )}
                </div>
                {local && discoveredOllama.length > 0 && (
                  <div className="tag-strip" style={{ marginTop: 8 }}>
                    {discoveredOllama.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className="tag-chip"
                        style={{ cursor: 'pointer', color: modelId === m ? 'var(--text)' : undefined, borderColor: modelId === m ? 'var(--ok)' : undefined }}
                        onClick={() => setModelId(m)}
                      >
                        ✓ {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {local && <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" disabled={isSelectedHeld} checked={!isSelectedHeld && makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
                <span>Set as default model in Chat</span>
              </label>}
              <button className="btn btn-primary" disabled={busy || signingIn || !modelId.trim() || (needsProviderKey(tpl.connector, baseUrl) && !apiKey.trim())} onClick={() => void handleAddModel()}>
                {isSelectedHeld ? 'Save profile only' : 'Add model'}
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Saved profiles ({userModels.length})</h3>
              <span className="muted">Removing a profile does not revoke remote access.</span>
            </div>

            {userModels.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No profiles yet. Offline templates are available without a model.
              </p>
            ) : (
              <div className="grid-2">
                {userModels.map((m) => {
                  const isCli = m.connector === 'claude_code' || m.connector === 'codex_cli';
                  return (
                    <div key={m.id} className="stat-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <strong>{m.label}</strong>
                          <div className="muted mono">{m.modelId} · {m.connector}</div>
                          {editing?.id === m.id ? <form onSubmit={async e=>{
                            e.preventDefault();
                            if (!editing.value.trim() || busy) return;
                            setBusy(true);
                            try {
                              await onSaveModel({...m, modelId:editing.value.trim(), apiKey:editing.key?.trim() || undefined});
                              setEditing(null);
                              setFeedback('Saved model for '+m.label);
                            } catch (error) { setFeedback(String(error)); }
                            finally { setBusy(false); }
                          }}>
                            <input aria-label="Model ID" className="input mono" value={editing.value} onChange={e=>setEditing({...editing,value:e.target.value})}/>
                            {m.authMode === 'api_key' && <input className="input" type="password" autoComplete="off"
                              aria-label="Replacement API key" placeholder={m.hasSecret ? 'Leave blank to keep key' : 'Enter API key'}
                              value={editing.key || ''} onChange={e => setEditing({...editing,key:e.target.value})} />}
                            {isCli && <button type="button" className="btn btn-sm" onClick={()=>setEditing({id:m.id,value:'default'})}>Account default</button>}
                            <button className="btn btn-primary btn-sm" disabled={busy || !editing.value.trim()}>Save</button>
                            <button type="button" className="btn btn-sm" onClick={()=>setEditing(null)}>Cancel</button>
                          </form> : <button className="btn btn-sm" onClick={()=>setEditing({id:m.id,value:m.modelId})}>{m.authMode === 'api_key' ? 'Change model or key' : 'Change model'}</button>}
                          {m.baseUrl && <div className="muted mono">{m.baseUrl}</div>}
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {m.isDefault && m.enabled && m.connector === 'local_ollama' && <span className="pill pill-info">Default</span>}
                          <span className={selectableProfile(m) ? 'pill pill-info' : 'pill pill-warn'}>
                            {!supportsProvider(m.connector) ? 'On HOLD' : !m.enabled ? 'Disabled' : selectableProfile(m) ? 'Enabled' : 'Key needed'}
                          </span>
                        </div>
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {!supportsProvider(m.connector) ? 'Reference only'
                          : m.connector !== 'local_ollama' ? (m.baseUrl || m.connector) + ' · confirmation required'
                          : 'Local Ollama loopback runtime (verify OLLAMA_NO_CLOUD=1)'}
                      </div>
                      {(testedModels[m.id]?.length ?? 0) > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {testedModels[m.id].length > 8 && (
                            <input
                              className="input mono"
                              style={{ padding: '4px 8px', fontSize: 12 }}
                              aria-label={`Filter verified models for ${m.label}`}
                              placeholder={`Filter ${testedModels[m.id].length} verified models…`}
                              value={modelFilter[m.id] || ''}
                              onChange={(e) => setModelFilter((prev) => ({ ...prev, [m.id]: e.target.value }))}
                            />
                          )}
                          <div className="tag-strip" style={{ margin: 0 }}>
                            {testedModels[m.id]
                              .filter((id) => !modelFilter[m.id]?.trim() || id.toLowerCase().includes(modelFilter[m.id].trim().toLowerCase()))
                              .slice(0, 10)
                              .map((mid) => (
                                <button
                                  key={mid}
                                  type="button"
                                  className="tag-chip"
                                  disabled={busy || mid === m.modelId}
                                  style={{ cursor: 'pointer', color: mid === m.modelId ? 'var(--text)' : undefined, borderColor: mid === m.modelId ? 'var(--ok)' : undefined }}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onSaveModel({ ...m, modelId: mid });
                                      setFeedback(`Updated ${m.label} to ${mid}.`);
                                    } catch (err) {
                                      setFeedback(String((err as Error)?.message || 'Could not update model ID.'));
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  {mid === m.modelId ? `✓ ${mid}` : mid}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                        {m.connector === 'local_ollama' && m.enabled && !m.isDefault && (
                          <button
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await onSaveModel({ ...m, isDefault: true });
                                setFeedback('Saved your default local model.');
                              } catch { setFeedback('Could not save the default. Refresh your model list.'); }
                              finally { setBusy(false); }
                            }}
                          >
                            Set default
                          </button>
                        )}
                        <button
                          className="btn btn-sm"
                          disabled={busy || !selectableProfile(m)}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const res = await onTestModel(m.id);
                              const ids = (res.models || []).map((item) => item.id).filter(Boolean);
                              setTestedModels((prev) => ({ ...prev, [m.id]: ids }));
                              setFeedback(`${m.label} · ${res.status} — ${res.detail}${ids.length > 0 ? ` (${ids.length} model${ids.length === 1 ? '' : 's'} returned)` : ''}`);
                            } catch { setFeedback('Could not test this profile. Check access and the endpoint.'); }
                            finally { setBusy(false); }
                          }}
                        >
                          Test
                        </button>
                        <button
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try { await onToggleModel(m.id, !m.enabled); }
                            catch { setFeedback('Could not change this profile. Refresh your model list.'); }
                            finally { setBusy(false); }
                          }}
                        >
                          {supportsProvider(m.connector) ? (m.enabled ? 'Disable' : 'Enable') : (m.enabled ? 'Hide in lists' : 'Show in lists')}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            try {
                              await onRemoveModel(m.id);
                              setFeedback('Local profile removed. Provider login and remote keys are unchanged.');
                            } catch {
                              setFeedback('Could not confirm removal. Refresh profiles and review credential ownership.');
                            }
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'colab' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Exchange Colab files</h3>
                <p className="muted">Save a JSON job, run it separately, then paste the result here. Nothing is uploaded by Nexora.</p>
              </div>
              <button className="btn btn-sm" onClick={() => onOpenExternal('https://colab.research.google.com/')}>
                Open Colab ↗
              </button>
            </div>
            <p className="banner">JSON only · Live MCP is on HOLD. Check the title, objective and workspace ID before sharing. Leave out credentials and private data.</p>
            <details className="colab-preferences">
              <summary>File preferences</summary>
              <p className="muted">The account label stays on this device. The runtime is a preference for a separate runner.</p>
              <div className="grid-2">
                <label>Account label (optional)
                  <input className="input" value={colabEmail} onChange={e => setColabEmail(e.target.value)} />
                </label>
                <label>Default runtime
                  <select className="select" value={colabDefaultRuntime} onChange={e => {
                    const runtime = e.target.value as typeof colabRuntime;
                    setColabDefaultRuntime(runtime);
                    setColabRuntime(runtime);
                  }}>
                    <option value="cpu">CPU</option><option value="t4">Tesla T4 GPU</option><option value="l4">NVIDIA L4 GPU</option>
                  </select>
                </label>
              </div>
              <button type="button" className="btn btn-sm" onClick={async () => {
                try {
                  await onUpdateWorkspace({ colabAccountEmail: colabEmail.trim(), colabDefaultRuntime });
                  setFeedback('File preferences saved on this device.');
                } catch {
                  setFeedback('Could not save preferences. Check the workspace and try again.');
                }
              }}>Save preferences</button>
            </details>
            <div className="grid-2">
              <div>
                <div className="field">
                  <label htmlFor="job-title">Job title</label>
                  <input id="job-title" placeholder="e.g. Summarize this month's orders" className="input" value={colabTitle} onChange={(e) => setColabTitle(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="job-objective">Objective (included as written)</label>
                  <textarea id="job-objective" className="textarea" value={colabObj} onChange={(e) => setColabObj(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="job-runtime">Requested runtime</label>
                  <select id="job-runtime" className="select" value={colabRuntime} onChange={(e) => setColabRuntime(e.target.value as 'cpu' | 't4' | 'l4')}>
                    <option value="cpu">CPU Runtime (Research / Python / Data)</option>
                    <option value="t4">Tesla T4 GPU (Open-Weight AI / ML)</option>
                    <option value="l4">NVIDIA L4 GPU (Heavy Model Runs)</option>
                  </select>
                </div>
                <button
                  className="btn btn-primary"
                  disabled={exportingJob || !colabTitle.trim() || !colabObj.trim()}
                  onClick={async () => {
                    setExportingJob(true);
                    try {
                      setFeedback(await onExportColabJob(colabTitle, colabObj, colabRuntime));
                    } catch {
                      setFeedback('Export could not be confirmed. Check the destination and use a new JSON filename.');
                    } finally {
                      setExportingJob(false);
                    }
                  }}
                >
                  Save new job JSON
                </button>
              </div>

              <div>
                <div className="field">
                  <label htmlFor="job-result">Result JSON from a separate runner</label>
                  <textarea id="job-result"
                    className="textarea mono"
                    style={{ minHeight: 155 }}
                    placeholder='Paste nexora-colab-result-<jobId>.json here...'
                    value={colabResultText}
                    onChange={(e) => setColabResultText(e.target.value)}
                  />
                </div>
                <button
                  className="btn btn-primary"
                  disabled={importingJob || !colabResultText.trim()}
                  onClick={async () => {
                    setImportingJob(true);
                    try {
                      const res = await onImportColabResult(colabResultText);
                      setFeedback(`${res.accepted ? 'ACCEPTED' : 'REJECTED'}: ${res.reason}`);
                      if (res.accepted) setColabResultText(current => current === colabResultText ? '' : current);
                    } catch {
                      setFeedback('Could not confirm import. Check recent jobs before trying again.');
                    } finally {
                      setImportingJob(false);
                    }
                  }}
                >
                  Validate & Import Result
                </button>
                {colabJobs.length > 0 && (
                  <div className="muted mono" style={{ marginTop: 10 }}>
                    Recent jobs: {colabJobs.slice(0, 4).map((j) => `${j.jobId} (${j.status})`).join(' · ')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
