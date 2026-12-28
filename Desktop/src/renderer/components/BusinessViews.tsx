import React, { useState } from 'react';
import type {
  ActivityLogEntry,
  FinanceEntry,
  KnowledgeDocument,
  LanguageCode,
  OpportunityRecord,
  ProjectRecord,
  WorkspaceRecord,
} from '../../shared/types';
import { statusPillClass } from './PrimaryViews';

// ==================== 7. OPPORTUNITIES / SALES VIEW ====================
export const SalesView: React.FC<{
  opportunities: OpportunityRecord[];
  onCreateOpportunity: (input: {
    kind: OpportunityRecord['kind'];
    title: string;
    buyer: string;
    country: string;
    industry?: string;
    sourceUrl?: string;
    deadline?: string | null;
    eligibility?: OpportunityRecord['eligibility'];
    budgetText?: string;
    evidence: string;
  }) => Promise<void>;
  onUpdateStatus: (oppId: string, status: OpportunityRecord['status']) => Promise<void>;
  onDraftProposal: (oppId: string) => Promise<void>;
  onConfirmWin: (oppId: string) => Promise<void>;
  onExportCrm: () => Promise<string>;
  onOpenExternal: (url: string) => void;
}> = ({ opportunities, onCreateOpportunity, onUpdateStatus, onDraftProposal, onConfirmWin, onExportCrm, onOpenExternal }) => {
  const [tab, setTab] = useState<'posted' | 'prospect' | 'inbound' | 'closed'>('posted');
  const [crmJsonPreview, setCrmJsonPreview] = useState('');
  const [salesError, setSalesError] = useState('');
  const [salesStatus, setSalesStatus] = useState('');
  const [exportingCrm, setExportingCrm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [kind, setKind] = useState<OpportunityRecord['kind']>('posted');
  const [title, setTitle] = useState('');
  const [buyer, setBuyer] = useState('');
  const [country, setCountry] = useState('');
  const [industry, setIndustry] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [deadline, setDeadline] = useState('');
  const [eligibility, setEligibility] = useState<OpportunityRecord['eligibility']>('unclear');
  const [evidence, setEvidence] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const filtered = opportunities.filter((o) => {
    if (tab === 'closed') return o.status === 'closed_rejected' || o.status === 'suppressed' || o.status === 'lost';
    return o.kind === tab && o.status !== 'closed_rejected' && o.status !== 'suppressed' && o.status !== 'lost';
  });
  const categoryCount = (k: OpportunityRecord['kind']) =>
    opportunities.filter((o) => o.kind === k && o.status !== 'closed_rejected' && o.status !== 'suppressed' && o.status !== 'lost').length;

  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">Sales Pipeline — Posted Projects vs Speculative Prospects</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            Real posted opportunities and speculative business prospects are kept strictly separate. Local previews omit demo records, evidence and drafts.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Close Form' : '+ Add Opportunity'}
          </button>
          <button
            className="btn btn-sm"
            disabled={exportingCrm}
            onClick={async () => {
              setSalesError('');
              setExportingCrm(true);
              try {
                const out = await onExportCrm();
                setCrmJsonPreview(out);
              } catch {
                setSalesError('Could not build the local opportunity summary.');
              } finally {
                setExportingCrm(false);
              }
            }}
          >
            {exportingCrm ? 'Loading…' : 'Preview summary'}
          </button>
        </div>
      </div>

      {salesStatus && <div role="status" className="banner banner-ok">{salesStatus}</div>}
      {salesError && <div role="alert" className="banner banner-danger">{salesError}</div>}

      {showAdd && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Record Verified Opportunity or Lead</h3>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="opp-kind">Category</label>
              <select id="opp-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as OpportunityRecord['kind'])}>
                <option value="posted">Posted Project / RFP</option>
                <option value="prospect">Speculative Prospect</option>
                <option value="inbound">Inbound Enquiry</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="opp-title">Title</label>
              <input id="opp-title" className="input" placeholder="e.g. Clinic Booking & Intake Web App" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="opp-buyer">Client / Buyer</label>
              <input id="opp-buyer" className="input" placeholder="e.g. Al Noor Medical" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
            </div>
          </div>
          <div className="grid-4" style={{ marginTop: 8 }}>
            <div className="field">
              <label htmlFor="opp-country">Country / Market</label>
              <input id="opp-country" className="input" placeholder="UAE / UK / USA" value={country} onChange={(e) => setCountry(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="opp-industry">Industry</label>
              <input id="opp-industry" className="input" placeholder="Healthcare / Retail" value={industry} onChange={(e) => setIndustry(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="opp-budget">Budget</label>
              <input id="opp-budget" className="input" placeholder="e.g. $3,500" value={budgetText} onChange={(e) => setBudgetText(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="opp-deadline">Deadline (YYYY-MM-DD)</label>
              <input id="opp-deadline" className="input" placeholder="2027-02-15" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </div>
          </div>
          <div className="grid-2" style={{ marginTop: 8 }}>
            <div className="field">
              <label htmlFor="opp-url">Official HTTPS Source URL (optional)</label>
              <input id="opp-url" className="input" placeholder="https://..." value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="opp-elig">Remote Eligibility</label>
              <select id="opp-elig" className="select" value={eligibility} onChange={(e) => setEligibility(e.target.value as OpportunityRecord['eligibility'])}>
                <option value="confirmed">Confirmed remote eligible</option>
                <option value="unclear">Needs verification</option>
                <option value="not_applicable">Not applicable (prospect)</option>
                <option value="ineligible">Ineligible</option>
              </select>
            </div>
          </div>
          <div className="field" style={{ marginTop: 8 }}>
            <label htmlFor="opp-evidence">Verified Evidence / Notes</label>
            <textarea id="opp-evidence" className="textarea" style={{ minHeight: 68 }} placeholder="Key verified requirements, pain points, and source context..." value={evidence} onChange={(e) => setEvidence(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <button className="btn btn-sm" onClick={() => setShowAdd(false)}>Cancel</button>
            <button
              className="btn btn-primary btn-sm"
              disabled={savingNew || !title.trim() || !buyer.trim() || !country.trim() || !evidence.trim()}
              onClick={async () => {
                setSalesError('');
                setSalesStatus('');
                setSavingNew(true);
                try {
                  await onCreateOpportunity({
                    kind,
                    title: title.trim(),
                    buyer: buyer.trim(),
                    country: country.trim(),
                    industry: industry.trim(),
                    sourceUrl: sourceUrl.trim() || undefined,
                    budgetText: budgetText.trim(),
                    deadline: deadline.trim() || null,
                    eligibility,
                    evidence: evidence.trim(),
                  });
                  setTab(eligibility === 'ineligible' ? 'closed' : kind);
                  setTitle('');
                  setBuyer('');
                  setCountry('');
                  setIndustry('');
                  setSourceUrl('');
                  setBudgetText('');
                  setDeadline('');
                  setEligibility('unclear');
                  setEvidence('');
                  setShowAdd(false);
                  setSalesStatus('Opportunity saved to your local pipeline.');
                } catch (err) {
                  setSalesError(String((err as Error)?.message || 'Could not save opportunity.'));
                } finally {
                  setSavingNew(false);
                }
              }}
            >
              {savingNew ? 'Saving…' : 'Save Opportunity'}
            </button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        <button className={`btn btn-sm ${tab === 'posted' ? 'btn-primary' : ''}`} onClick={() => setTab('posted')}>
          Posted Projects ({categoryCount('posted')})
        </button>
        <button className={`btn btn-sm ${tab === 'prospect' ? 'btn-primary' : ''}`} onClick={() => setTab('prospect')}>
          Speculative Prospects ({categoryCount('prospect')})
        </button>
        <button className={`btn btn-sm ${tab === 'inbound' ? 'btn-primary' : ''}`} onClick={() => setTab('inbound')}>
          Inbound ({categoryCount('inbound')})
        </button>
        <button className={`btn btn-sm ${tab === 'closed' ? 'btn-primary' : ''}`} onClick={() => setTab('closed')}>
          Closed / Rejected ({opportunities.filter((o) => o.status === 'closed_rejected' || o.status === 'suppressed' || o.status === 'lost').length})
        </button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Opportunity</th><th>Market</th><th>Eligibility (PK Remote)</th><th>Budget</th><th>Deadline</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="muted">No items in this category yet. Click &ldquo;+ Add Opportunity&rdquo; to record one.</td></tr>
              )}
              {filtered.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.title}</strong> {o.isDemoFixture && <span className="pill pill-warn">Fixture</span>}
                    <div className="muted">
                      {o.buyer} ·{' '}
                      {o.sourceUrl.startsWith('https://') ? (
                        <a href="#" style={{ color: 'var(--accent)' }} onClick={(e) => { e.preventDefault(); onOpenExternal(o.sourceUrl); }}>{o.sourceUrl}</a>
                      ) : (
                        <span className="mono">{o.sourceUrl}</span>
                      )}
                    </div>
                    <div className="muted" style={{ marginTop: 3 }}>{o.evidence}</div>
                  </td>
                  <td>{o.country}</td>
                  <td><span className={`pill ${o.eligibility === 'confirmed' ? 'pill-ok' : 'pill-warn'}`}>{o.eligibility}</span></td>
                  <td className="mono">{o.budgetText || 'Unstated'}</td>
                  <td className="mono">{o.deadline ? o.deadline.slice(0, 10) : '—'}</td>
                  <td><span className={`pill ${statusPillClass(o.status)}`}>{o.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {o.status !== 'closed_rejected' && o.status !== 'suppressed' && o.status !== 'lost' && o.status !== 'won' && (
                        <button
                          className="btn btn-sm"
                          disabled={busyId === o.id}
                          onClick={async () => {
                            if (busyId) return;
                            setSalesError('');
                            setBusyId(o.id);
                            try { await onDraftProposal(o.id); }
                            catch (err) { setSalesError(String((err as Error)?.message || 'Could not draft proposal.')); }
                            finally { setBusyId(null); }
                          }}
                        >
                          Draft Proposal
                        </button>
                      )}
                      {o.kind === 'posted' && o.status === 'open' && (
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busyId === o.id}
                          onClick={async () => {
                            if (busyId) return;
                            setSalesError('');
                            setBusyId(o.id);
                            try { await onConfirmWin(o.id); }
                            catch { setSalesError('Could not create a project. Check owner access and opportunity status.'); }
                            finally { setBusyId(null); }
                          }}
                        >
                          {busyId === o.id ? 'Working…' : o.isDemoFixture ? 'Create demo project' : 'Confirm Win → Project'}
                        </button>
                      )}
                      {o.status !== 'won' && (
                        <button
                          className="btn btn-sm"
                          disabled={busyId === o.id}
                          onClick={async () => {
                            if (busyId) return;
                            setSalesError('');
                            setBusyId(o.id);
                            const nextStatus = o.status === 'suppressed' || o.status === 'closed_rejected' || o.status === 'lost' ? 'open' : 'suppressed';
                            try {
                              await onUpdateStatus(o.id, nextStatus);
                              setSalesStatus(nextStatus === 'open' ? 'Reopened opportunity.' : 'Archived opportunity.');
                            } catch (err) {
                              setSalesError(String((err as Error)?.message || 'Could not update status.'));
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          {o.status === 'suppressed' || o.status === 'closed_rejected' || o.status === 'lost' ? 'Reopen' : 'Archive'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {crmJsonPreview && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Local opportunity summary</h3>
            <button className="btn btn-sm" onClick={() => setCrmJsonPreview('')}>Close</button>
          </div>
          <pre className="mono" style={{ maxHeight: 220, overflow: 'auto' }}>{crmJsonPreview}</pre>
        </div>
      )}
    </div>
  );
};

// ==================== 8. PROJECTS VIEW ====================
export const ProjectsView: React.FC<{
  projects: ProjectRecord[];
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<ProjectRecord, 'status' | 'scope' | 'designPreviewNote' | 'codeReviewNote' | 'qaEvidence' | 'milestones' | 'deliveryChecklist'>>,
  ) => Promise<void>;
  onCreateDraftInvoice: (projectId: string, amountCents: number, currency: string, reference: string, note: string) => Promise<void>;
  onExportProject?: (projectId: string) => Promise<string | null>;
}> = ({ projects, onUpdateProject, onCreateDraftInvoice, onExportProject }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [projError, setProjError] = useState('');
  const [projStatus, setProjStatus] = useState('');
  const [newMilestone, setNewMilestone] = useState<Record<string, { title: string; due: string }>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, { designPreviewNote?: string; codeReviewNote?: string; qaEvidence?: string }>>({});
  const [invoiceProjectId, setInvoiceProjectId] = useState<string | null>(null);
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceCurrency, setInvoiceCurrency] = useState('USD');

  const savePatch = async (
    projectId: string,
    patch: Parameters<typeof onUpdateProject>[1],
    okMsg: string,
  ): Promise<boolean> => {
    if (busyId) return false;
    setBusyId(projectId);
    setProjError('');
    setProjStatus('');
    try {
      await onUpdateProject(projectId, patch);
      setProjStatus(okMsg);
      return true;
    } catch (err) {
      setProjError(String((err as Error)?.message || 'Could not update project.'));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <h2 className="card-title" style={{ marginBottom: 10 }}>Delivery Projects (Founder-Confirmed Wins Only)</h2>
      {projError && <div role="alert" className="banner banner-danger">{projError}</div>}
      {projStatus && <div role="status" className="banner banner-ok">{projStatus}</div>}

      {projects.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No active client projects yet. Only an opportunity explicitly confirmed as Won by the owner in Opportunities creates a linked delivery workspace.
          </p>
        </div>
      ) : (
        projects.map((p) => {
          const doneMilestones = p.milestones.filter((m) => m.done).length;
          const draft = newMilestone[p.id] ?? { title: '', due: '' };
          return (
            <div key={p.id} className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">{p.name} {p.isDemoFixture && <span className="pill pill-warn">Demo project</span>}</h3>
                  <div className="muted">
                    Client: {p.client} · Invoice Ref: <span className="mono">{p.invoiceDraftRef}</span> · Milestones: <span className="mono">{doneMilestones}/{p.milestones.length}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    aria-label={`Status for ${p.name}`}
                    className="select"
                    style={{ width: 'auto', minWidth: 130 }}
                    disabled={busyId === p.id}
                    value={p.status}
                    onChange={(e) => void savePatch(p.id, { status: e.target.value as ProjectRecord['status'] }, `Updated status for ${p.name}.`)}
                  >
                    <option value="active">active</option>
                    <option value="qa_review">qa_review</option>
                    <option value="completed">completed</option>
                    <option value="paused">paused</option>
                  </select>
                  <button
                    className="btn btn-sm"
                    disabled={busyId === p.id}
                    onClick={() => {
                      setInvoiceProjectId(invoiceProjectId === p.id ? null : p.id);
                      setInvoiceAmount('');
                    }}
                  >
                    + Draft Invoice
                  </button>
                  {onExportProject && (
                    <button
                      className="btn btn-sm"
                      disabled={busyId === p.id}
                      onClick={async () => {
                        setBusyId(p.id);
                        setProjError('');
                        setProjStatus('');
                        try {
                          const saved = await onExportProject(p.id);
                          if (saved) setProjStatus(`Exported project brief to ${saved}`);
                        } catch (err) {
                          setProjError(String((err as Error)?.message || 'Could not export project brief.'));
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      Export .md
                    </button>
                  )}
                </div>
              </div>

              {invoiceProjectId === p.id && (
                <div className="stat-card" style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      aria-label="Draft invoice amount"
                      className="input"
                      style={{ width: 150 }}
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Amount (e.g. 2500)"
                      value={invoiceAmount}
                      onChange={(e) => setInvoiceAmount(e.target.value)}
                    />
                    <input
                      aria-label="Draft invoice currency"
                      className="input"
                      style={{ width: 90 }}
                      value={invoiceCurrency}
                      onChange={(e) => setInvoiceCurrency(e.target.value)}
                      placeholder="USD"
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={busyId === p.id || !invoiceAmount.trim()}
                      onClick={async () => {
                        const cleanAmt = invoiceAmount.trim();
                        const cleanCur = invoiceCurrency.trim().toUpperCase();
                        const [w, f = ''] = cleanAmt.split('.');
                        const cents = Number(w + f.padEnd(2, '0'));
                        if (!/^(?:\d+|\d*\.\d{1,2})$/.test(cleanAmt) || !Number.isSafeInteger(cents)) {
                          setProjError('Enter a valid non-negative invoice amount.');
                          return;
                        }
                        if (!/^[A-Z]{3}$/.test(cleanCur)) {
                          setProjError('Enter a 3-letter currency code.');
                          return;
                        }
                        setBusyId(p.id);
                        setProjError('');
                        try {
                          const ref = `${p.invoiceDraftRef}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
                          await onCreateDraftInvoice(p.id, cents, cleanCur, ref, `Draft invoice for ${p.name}`);
                          setInvoiceProjectId(null);
                          setInvoiceAmount('');
                          setProjStatus(`Created non-revenue draft invoice ${ref} in Finance.`);
                        } catch (err) {
                          setProjError(String((err as Error)?.message || 'Could not create draft invoice.'));
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      Save Non-Revenue Draft
                    </button>
                    <button className="btn btn-sm" onClick={() => setInvoiceProjectId(null)}>Cancel</button>
                  </div>
                </div>
              )}

              <p>{p.scope}</p>

              <div className="grid-2" style={{ marginBottom: 12 }}>
                <div className="stat-card">
                  <strong>Milestones ({doneMilestones}/{p.milestones.length})</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {p.milestones.map((m, idx) => (
                      <label key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                        <input
                          type="checkbox"
                          disabled={busyId === p.id}
                          checked={m.done}
                          onChange={(e) => {
                            const next = p.milestones.map((item, i) => (i === idx ? { ...item, done: e.target.checked } : item));
                            void savePatch(p.id, { milestones: next }, `Updated milestone "${m.title}".`);
                          }}
                        />
                        <span style={{ textDecoration: m.done ? 'line-through' : 'none', opacity: m.done ? 0.65 : 1 }}>{m.title}</span>
                        <span className="mono muted" style={{ marginLeft: 'auto', fontSize: 11 }}>{m.due}</span>
                      </label>
                    ))}
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <input
                        aria-label={`Add milestone for ${p.name}`}
                        className="input"
                        placeholder="Add milestone..."
                        value={draft.title}
                        onChange={(e) => setNewMilestone((prev) => ({ ...prev, [p.id]: { ...draft, title: e.target.value } }))}
                      />
                      <input
                        aria-label={`Milestone due date for ${p.name}`}
                        className="input"
                        style={{ width: 96 }}
                        placeholder="Day 12"
                        value={draft.due}
                        onChange={(e) => setNewMilestone((prev) => ({ ...prev, [p.id]: { ...draft, due: e.target.value } }))}
                      />
                      <button
                        className="btn btn-sm"
                        disabled={busyId === p.id || !draft.title.trim()}
                        onClick={async () => {
                          const next = [...p.milestones, { title: draft.title.trim(), due: draft.due.trim() || 'TBD', done: false }];
                          const ok = await savePatch(p.id, { milestones: next }, 'Added project milestone.');
                          if (ok) {
                            setNewMilestone((prev) => ({ ...prev, [p.id]: { title: '', due: '' } }));
                          }
                        }}
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>

                <div className="stat-card">
                  <strong>Delivery Checklist ({p.deliveryChecklist.filter((c) => c.done).length}/{p.deliveryChecklist.length})</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {p.deliveryChecklist.map((c, idx) => (
                      <label key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                        <input
                          type="checkbox"
                          disabled={busyId === p.id}
                          checked={c.done}
                          onChange={(e) => {
                            const next = p.deliveryChecklist.map((item, i) => (i === idx ? { ...item, done: e.target.checked } : item));
                            void savePatch(p.id, { deliveryChecklist: next }, `Updated checklist item.`);
                          }}
                        />
                        <span style={{ textDecoration: c.done ? 'line-through' : 'none', opacity: c.done ? 0.65 : 1 }}>{c.item}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid-3">
                <div className="stat-card">
                  <label htmlFor={`design-note-${p.id}`}><strong>Design Preview</strong></label>
                  <textarea
                    id={`design-note-${p.id}`}
                    className="textarea"
                    style={{ minHeight: 62, marginTop: 6 }}
                    value={noteDrafts[p.id]?.designPreviewNote ?? p.designPreviewNote}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [p.id]: { ...prev[p.id], designPreviewNote: e.target.value } }))
                    }
                  />
                </div>
                <div className="stat-card">
                  <label htmlFor={`code-note-${p.id}`}><strong>Code Review</strong></label>
                  <textarea
                    id={`code-note-${p.id}`}
                    className="textarea"
                    style={{ minHeight: 62, marginTop: 6 }}
                    value={noteDrafts[p.id]?.codeReviewNote ?? p.codeReviewNote}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [p.id]: { ...prev[p.id], codeReviewNote: e.target.value } }))
                    }
                  />
                </div>
                <div className="stat-card">
                  <label htmlFor={`qa-note-${p.id}`}><strong>QA Evidence</strong></label>
                  <textarea
                    id={`qa-note-${p.id}`}
                    className="textarea"
                    style={{ minHeight: 62, marginTop: 6 }}
                    value={noteDrafts[p.id]?.qaEvidence ?? p.qaEvidence}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [p.id]: { ...prev[p.id], qaEvidence: e.target.value } }))
                    }
                  />
                </div>
              </div>
              {(() => {
                const d = noteDrafts[p.id];
                const dirtyNotes =
                  d &&
                  ((d.designPreviewNote !== undefined && d.designPreviewNote.trim() !== p.designPreviewNote) ||
                    (d.codeReviewNote !== undefined && d.codeReviewNote.trim() !== p.codeReviewNote) ||
                    (d.qaEvidence !== undefined && d.qaEvidence.trim() !== p.qaEvidence));
                if (!dirtyNotes) return null;
                return (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }}>
                    <button
                      className="btn btn-sm"
                      disabled={busyId === p.id}
                      onClick={() =>
                        setNoteDrafts((prev) => {
                          const next = { ...prev };
                          delete next[p.id];
                          return next;
                        })
                      }
                    >
                      Discard Notes
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={busyId === p.id}
                      onClick={async () => {
                        const ok = await savePatch(
                          p.id,
                          {
                            designPreviewNote: d.designPreviewNote ?? p.designPreviewNote,
                            codeReviewNote: d.codeReviewNote ?? p.codeReviewNote,
                            qaEvidence: d.qaEvidence ?? p.qaEvidence,
                          },
                          'Saved technical & QA notes.',
                        );
                        if (ok) {
                          setNoteDrafts((prev) => {
                            const next = { ...prev };
                            delete next[p.id];
                            return next;
                          });
                        }
                      }}
                    >
                      Save Notes
                    </button>
                  </div>
                );
              })()}
            </div>
          );
        })
      )}
    </div>
  );
};

// ==================== 9. FINANCE VIEW ====================
export const FinanceView: React.FC<{
  finance: {
    entries: FinanceEntry[];
    byCurrency: Record<string, { receiptsCents: number; expensesCents: number; modelCostsCents: number; invoiceDraftsCents: number; profitCents: number }>;
  };
  onAddEntry: (entry: { kind: FinanceEntry['kind']; amountCents: number; currency: string; reference: string; note: string }) => Promise<void>;
}> = ({ finance, onAddEntry }) => {
  const [kind, setKind] = useState<FinanceEntry['kind']>('receipt');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [financeError, setFinanceError] = useState('');
  const [saving, setSaving] = useState(false);

  const fmt = (cents: number, cur: string) => {
    const neg = cents < 0;
    const abs = Math.abs(Math.trunc(cents));
    return `${cur} ${neg ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  };
  const currencies = Object.keys(finance.byCurrency);

  return (
    <div>
      <div className="banner banner-ok">
        <span><strong>Multi-Currency Ledger:</strong> Receipts, expenses, model costs, and profit are tracked strictly per currency with exact integer cents. Unaccepted proposals and demo fixtures never count as revenue.</span>
      </div>

      <div className="grid-3" style={{ marginBottom: 14 }}>
        {currencies.length === 0 ? (
          <div className="stat-card"><div className="muted">Actual Collected Revenue</div><div className="stat-val">USD 0.00</div><div className="muted mono">0 entries recorded</div></div>
        ) : (
          currencies.map((cur) => {
            const b = finance.byCurrency[cur];
            return (
              <div key={cur} className="stat-card">
                <div className="muted">{cur} Ledger Summary</div>
                <div className="stat-val">{fmt(b.profitCents, cur)}</div>
                <div className="muted mono">
                  Receipts: {fmt(b.receiptsCents, cur)} · Expenses: {fmt(b.expensesCents, cur)} · Model: {fmt(b.modelCostsCents, cur)}
                </div>
                {b.invoiceDraftsCents > 0 && (
                  <div className="muted mono" style={{ marginTop: 3 }}>
                    Draft invoices (non-revenue): {fmt(b.invoiceDraftsCents, cur)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Record Verified Ledger Entry (Owner Only)</h3>
        <div className="grid-4">
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as FinanceEntry['kind'])}>
            <option value="receipt">Actual Receipt</option>
            <option value="expense">Operating Expense</option>
            <option value="model_cost">Reported Model Cost</option>
            <option value="invoice_draft">Invoice Draft (Non-Revenue)</option>
          </select>
          <input className="input" type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
          <input className="input" value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="USD / GBP / AED / PKR" />
          <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Unique Reference (e.g. INV-001)" />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Evidence / note" />
          <button
            className="btn btn-primary"
            disabled={saving || !ref.trim() || !amount.trim()}
            onClick={async () => {
              setFinanceError('');
              const cleanAmount = amount.trim();
              const cleanCurrency = currency.trim().toUpperCase();
              const [whole, fraction = ''] = cleanAmount.split('.');
              const amountCents = Number(whole + fraction.padEnd(2, '0'));
              if (!/^(?:\d+|\d*\.\d{1,2})$/.test(cleanAmount) || !Number.isSafeInteger(amountCents)) {
                setFinanceError('Enter a non-negative amount with up to two decimal places.');
                return;
              }
              if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
                setFinanceError('Enter a three-letter currency code such as USD.');
                return;
              }
              setSaving(true);
              try {
                await onAddEntry({ kind, amountCents, currency: cleanCurrency, reference: ref.trim(), note: note.trim() });
                setAmount('');
                setCurrency(cleanCurrency);
                setRef('');
                setNote('');
              } catch {
                setFinanceError('Could not save this entry. Check owner access and use a unique reference.');
              } finally {
                setSaving(false);
              }
            }}
          >
            Record Entry
          </button>
        </div>
        {financeError && <div role="alert" className="banner banner-danger">{financeError}</div>}
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Ledger Entries</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Kind</th><th>Reference</th><th>Amount</th><th>Note</th></tr></thead>
            <tbody>
              {finance.entries.length === 0 && <tr><td colSpan={5} className="muted">No entries yet.</td></tr>}
              {finance.entries.map((e) => (
                <tr key={e.id}>
                  <td className="mono muted">{e.recordedAt.slice(0, 10)}</td>
                  <td><span className="pill">{e.kind}</span> {e.isDemoFixture && <span className="pill pill-warn">Demo</span>}</td>
                  <td className="mono">{e.reference}</td>
                  <td className="mono">{fmt(e.amountCents, e.currency)}</td>
                  <td className="muted">{e.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ==================== 10. KNOWLEDGE & MEMORY VIEW ====================
export const KnowledgeView: React.FC<{
  docs: Array<KnowledgeDocument & { injectionFlagged?: boolean }>;
  onSearch: (q: string) => Promise<void>;
  onAdd: (doc: { scope: KnowledgeDocument['scope']; title: string; sourceRef: string; content: string }) => Promise<void>;
  onUpdate: (id: string, patch: { title: string; sourceRef: string; content: string }) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}> = ({ docs, onSearch, onAdd, onUpdate, onRevoke, onDelete }) => {
  const [q, setQ] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | KnowledgeDocument['scope']>('all');
  const [scope, setScope] = useState<KnowledgeDocument['scope']>('owner_fact');
  const [title, setTitle] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingDoc, setEditingDoc] = useState<{ id: string; title: string; sourceRef: string; content: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [knowledgeError, setKnowledgeError] = useState('');
  const [knowledgeStatus, setKnowledgeStatus] = useState('');

  const visibleDocs = scopeFilter === 'all' ? docs : docs.filter((d) => d.scope === scopeFilter);

  const runAction = async (fn: () => Promise<void>, okMessage: string, failMessage: string) => {
    if (busy) return;
    setBusy(true);
    setKnowledgeError('');
    setKnowledgeStatus('');
    try {
      await fn();
      setKnowledgeStatus(okMessage);
    } catch (err) {
      setKnowledgeError(String((err as Error)?.message || failMessage));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">Scoped Company Memory & Citations</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            Owner-approved facts, imported sources, AI suggestions, and restricted client docs are strictly separated. Untrusted files never alter tool permissions.
          </p>
        </div>
      </div>

      {knowledgeError && <div role="alert" className="banner banner-danger">{knowledgeError}</div>}
      {knowledgeStatus && <div role="status" className="banner banner-ok">{knowledgeStatus}</div>}

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Add Knowledge Document</h3>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="knowledge-scope">Trust Scope</label>
            <select id="knowledge-scope" className="select" value={scope} onChange={(e) => setScope(e.target.value as KnowledgeDocument['scope'])}>
              <option value="owner_fact">Owner-Approved Fact (Trusted)</option>
              <option value="imported_source">Imported External Source (Untrusted)</option>
              <option value="ai_suggestion">AI Suggestion (Unverified)</option>
              <option value="restricted_client">Restricted Client Document (Isolated)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="knowledge-title">Title</label>
            <input id="knowledge-title" className="input" placeholder="e.g. Minimum Website Pricing Policy" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="knowledge-source">Citation / Source Reference</label>
            <input id="knowledge-source" className="input" placeholder="Source URL or file citation" value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} />
          </div>
        </div>
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="knowledge-content">Document Content</label>
          <textarea
            id="knowledge-content"
            className="textarea"
            style={{ minHeight: 72 }}
            placeholder="Record company facts, pricing rules, delivery policies, or source notes..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button
            className="btn btn-primary"
            disabled={busy || !title.trim() || !content.trim()}
            onClick={() =>
              void runAction(
                async () => {
                  await onAdd({
                    scope,
                    title: title.trim(),
                    sourceRef: sourceRef.trim() || 'owner-manual-entry',
                    content: content.trim(),
                  });
                  setTitle('');
                  setSourceRef('');
                  setContent('');
                },
                'Saved document to scoped company memory.',
                'Could not save the knowledge document.',
              )
            }
          >
            {busy ? 'Saving…' : 'Save Document'}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Memory Store ({visibleDocs.length}{scopeFilter !== 'all' ? ` of ${docs.length}` : ''})</h3>
          <input
            aria-label="Search scoped memory"
            className="input"
            style={{ width: 280 }}
            placeholder="Search scoped memory..."
            value={q}
            onChange={(e) => {
              const nextQ = e.target.value;
              setQ(nextQ);
              void onSearch(nextQ).catch(() => setKnowledgeError('Could not search company memory.'));
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {(
            [
              ['all', 'All'],
              ['owner_fact', 'Owner Facts'],
              ['imported_source', 'Imported'],
              ['ai_suggestion', 'AI Suggestions'],
              ['restricted_client', 'Restricted'],
            ] as const
          ).map(([key, label]) => {
            const count = key === 'all' ? docs.length : docs.filter((d) => d.scope === key).length;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={scopeFilter === key}
                className={`btn btn-sm ${scopeFilter === key ? 'btn-primary' : ''}`}
                onClick={() => setScopeFilter(key)}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Scope</th><th>Citation</th><th>Content</th><th>Actions</th></tr></thead>
            <tbody>
              {visibleDocs.length === 0 && (
                <tr><td colSpan={5} className="muted">No matching documents in this scope.</td></tr>
              )}
              {visibleDocs.map((d) => (
                <tr key={d.id}>
                  {editingDoc?.id === d.id ? (
                    <td colSpan={5}>
                      <div className="grid-2" style={{ marginBottom: 8 }}>
                        <input
                          aria-label="Edit document title"
                          className="input"
                          value={editingDoc.title}
                          onChange={(e) => setEditingDoc({ ...editingDoc, title: e.target.value })}
                        />
                        <input
                          aria-label="Edit document citation"
                          className="input"
                          value={editingDoc.sourceRef}
                          onChange={(e) => setEditingDoc({ ...editingDoc, sourceRef: e.target.value })}
                        />
                      </div>
                      <textarea
                        aria-label="Edit document content"
                        className="textarea"
                        style={{ minHeight: 70, marginBottom: 8 }}
                        value={editingDoc.content}
                        onChange={(e) => setEditingDoc({ ...editingDoc, content: e.target.value })}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busy || !editingDoc.title.trim() || !editingDoc.content.trim()}
                          onClick={() =>
                            void runAction(
                              async () => {
                                await onUpdate(d.id, {
                                  title: editingDoc.title.trim(),
                                  sourceRef: editingDoc.sourceRef.trim() || 'owner-manual-entry',
                                  content: editingDoc.content.trim(),
                                });
                                setEditingDoc(null);
                              },
                              `Updated "${editingDoc.title.trim()}".`,
                              'Could not update document.',
                            )
                          }
                        >
                          Save Changes
                        </button>
                        <button className="btn btn-sm" disabled={busy} onClick={() => setEditingDoc(null)}>Cancel</button>
                      </div>
                    </td>
                  ) : (
                    <>
                      <td><strong>{d.title}</strong> {d.injectionFlagged && <span className="pill pill-danger">Injection Stripped</span>}</td>
                      <td><span className={`pill ${d.scope === 'owner_fact' ? 'pill-ok' : d.scope === 'restricted_client' ? 'pill-danger' : 'pill-warn'}`}>{d.scope}</span></td>
                      <td className="mono muted">{d.sourceRef}</td>
                      <td>{d.content.slice(0, 180)}</td>
                      <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => setEditingDoc({ id: d.id, title: d.title, sourceRef: d.sourceRef, content: d.content })}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => void runAction(() => onRevoke(d.id), `Revoked "${d.title}".`, 'Could not revoke document.')}
                        >
                          Revoke
                        </button>
                        {confirmDeleteId === d.id ? (
                          <>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  async () => {
                                    await onDelete(d.id);
                                    setConfirmDeleteId(null);
                                  },
                                  `Deleted "${d.title}".`,
                                  'Could not delete document.',
                                )
                              }
                            >
                              Confirm Delete
                            </button>
                            <button className="btn btn-sm" disabled={busy} onClick={() => setConfirmDeleteId(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirmDeleteId(d.id)}>
                            Delete
                          </button>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ==================== 11. ACTIVITY & SETTINGS VIEW ====================
export const ActivitySettingsView: React.FC<{
  mode: 'activity' | 'settings';
  workspace: WorkspaceRecord;
  activity: ActivityLogEntry[];
  scheduleStatus: {
    enabled: boolean;
    scheduleTime: string;
    timezone: string;
    nextRunLabel: string;
    lastSuccessfulRun: string | null;
    activeScheduler: string;
    catchUpPolicy: string;
    sleepWarning: string;
  } | null;
  userDataPath: string;
  appVersion: string;
  updaterState?: {
    status: string;
    platform: string;
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    progressPercent: number;
    verifiedSha256: string | null;
    installCommand: string | null;
    releaseNotesUrl: string | null;
    lastCheckedAt: string | null;
    message: string;
  } | null;
  securityStatus?: {
    platform: string;
    arch: string;
    version: string;
    packaged: boolean;
    sandboxEnabled: boolean;
    contextIsolation: boolean;
    nodeIntegrationDisabled: boolean;
    strictCspEnabled: boolean;
    permissionLockdown: boolean;
    deviceAccessBlocked: boolean;
    singleInstanceLock: boolean;
    osEncryptionAvailable: boolean;
    osEncryptionEngine: string;
    trustedUpdateOrigin: string;
    licenseTier: string;
    licenseMode: string;
  } | null;
  onCheckUpdates?: () => Promise<void>;
  onDownloadUpdate?: () => Promise<void>;
  onInstallUpdate?: () => Promise<void>;
  onOpenExternal?: (url: string) => void;
  onUpdateWorkspace: (patch: Partial<WorkspaceRecord>) => Promise<void>;
  onBackup: () => Promise<void>;
  onGenerateReport?: () => Promise<{ generatedAt: string; markdown: string }>;
  onExportReport?: () => Promise<string | null>;
  onDeleteWorkspaceData: () => Promise<void>;
}> = ({
  mode,
  workspace,
  activity,
  scheduleStatus,
  userDataPath,
  appVersion,
  updaterState,
  securityStatus,
  onCheckUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenExternal,
  onUpdateWorkspace: saveWorkspace,
  onBackup,
  onGenerateReport,
  onExportReport,
  onDeleteWorkspaceData,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [actQuery, setActQuery] = useState('');
  const [actCategory, setActCategory] = useState<'all' | ActivityLogEntry['category']>('all');
  const [actLevel, setActLevel] = useState<'all' | ActivityLogEntry['level']>('all');
  const [reportPreview, setReportPreview] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportStatus, setReportStatus] = useState('');
  const [reportError, setReportError] = useState('');
  const onUpdateWorkspace = async (patch: Partial<WorkspaceRecord>) => {
    setSettingsError('');
    try { await saveWorkspace(patch); }
    catch {
      setSettingsError(patch.timezone !== undefined
        ? 'Time zone was not saved. Use a valid time zone such as Asia/Karachi or UTC.'
        : 'Could not save your changes. Check the value and your workspace permissions.');
    }
  };

  if (mode === 'activity') {
    const q = actQuery.trim().toLowerCase();
    const filteredAct = activity.filter((a) => {
      if (actCategory !== 'all' && a.category !== actCategory) return false;
      if (actLevel !== 'all' && a.level !== actLevel) return false;
      if (!q) return true;
      return `${a.message} ${a.detail} ${a.category}`.toLowerCase().includes(q);
    });
    return (
      <div>
        {(onGenerateReport || onExportReport) && (
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Executive Operations Report</h2>
                <p className="muted" style={{ margin: '2px 0 0' }}>
                  Generated directly from local SQLite records (real vs demo counts separated, zero fabricated metrics).
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {onGenerateReport && (
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={reportBusy}
                    onClick={async () => {
                      setReportBusy(true);
                      setReportError('');
                      setReportStatus('');
                      try {
                        const res = await onGenerateReport();
                        setReportPreview(res.markdown);
                        setReportStatus(`Generated report at ${res.generatedAt.slice(0, 19).replace('T', ' ')} UTC.`);
                      } catch (err) {
                        setReportError(String((err as Error)?.message || 'Could not generate report.'));
                      } finally {
                        setReportBusy(false);
                      }
                    }}
                  >
                    {reportBusy ? 'Generating…' : 'Preview CEO Report'}
                  </button>
                )}
                {onExportReport && (
                  <button
                    className="btn btn-sm"
                    disabled={reportBusy}
                    onClick={async () => {
                      setReportBusy(true);
                      setReportError('');
                      setReportStatus('');
                      try {
                        const saved = await onExportReport();
                        if (saved) setReportStatus(`Exported CEO report to ${saved}`);
                      } catch (err) {
                        setReportError(String((err as Error)?.message || 'Could not export report.'));
                      } finally {
                        setReportBusy(false);
                      }
                    }}
                  >
                    Export Report .md
                  </button>
                )}
                {reportPreview && (
                  <button className="btn btn-sm" onClick={() => setReportPreview('')}>
                    Hide
                  </button>
                )}
              </div>
            </div>
            {reportStatus && <div role="status" className="banner banner-ok">{reportStatus}</div>}
            {reportError && <div role="alert" className="banner banner-danger">{reportError}</div>}
            {reportPreview && (
              <pre
                className="mono"
                style={{
                  margin: '8px 0 0',
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 320,
                  overflow: 'auto',
                }}
              >
                {reportPreview}
              </pre>
            )}
          </div>
        )}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Private Audit &amp; Activity Log ({filteredAct.length} of {activity.length})</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                aria-label="Filter activity log"
                className="input"
                style={{ width: 200 }}
                placeholder="Search activity..."
                value={actQuery}
                onChange={(e) => setActQuery(e.target.value)}
              />
              <select
                aria-label="Filter activity category"
                className="select"
                style={{ width: 130 }}
                value={actCategory}
                onChange={(e) => setActCategory(e.target.value as 'all' | ActivityLogEntry['category'])}
              >
                <option value="all">All categories</option>
                <option value="system">system</option>
                <option value="workflow">workflow</option>
                <option value="approval">approval</option>
                <option value="connector">connector</option>
                <option value="colab">colab</option>
                <option value="usage">usage</option>
                <option value="security">security</option>
              </select>
              <select
                aria-label="Filter activity level"
                className="select"
                style={{ width: 110 }}
                value={actLevel}
                onChange={(e) => setActLevel(e.target.value as 'all' | ActivityLogEntry['level'])}
              >
                <option value="all">All levels</option>
                <option value="info">info</option>
                <option value="warn">warn</option>
                <option value="error">error</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Timestamp</th><th>Category</th><th>Level</th><th>Message</th><th>Detail</th></tr></thead>
              <tbody>
                {filteredAct.length === 0 && (
                  <tr><td colSpan={5} className="muted">No matching activity entries.</td></tr>
                )}
                {filteredAct.map((a) => (
                  <tr key={a.id}>
                    <td className="mono muted">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td><span className="pill">{a.category}</span></td>
                    <td><span className={`pill ${a.level === 'error' ? 'pill-danger' : a.level === 'warn' ? 'pill-warn' : 'pill-ok'}`}>{a.level}</span></td>
                    <td>{a.message}</td>
                    <td className="muted">{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {settingsError && <div role="alert" className="banner banner-danger">{settingsError}</div>}
      <div className="grid-2">
        <div className="card" key={workspace.id}>
          <h3 className="card-title" style={{ marginBottom: 10 }}>Company Profile & Workspace Preferences</h3>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="settings-company-name">Company Name</label>
              <input id="settings-company-name" className="input" aria-label="Company Name" defaultValue={workspace.companyName} onBlur={(e) => void onUpdateWorkspace({ companyName: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="settings-industry">Industry / Sector</label>
              <input id="settings-industry" className="input" defaultValue={workspace.companyIndustry} placeholder="e.g. Software Studio & AI Automation" onBlur={(e) => void onUpdateWorkspace({ companyIndustry: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="settings-description">Company Information & Description (synced to AI employees)</label>
            <textarea
              id="settings-description"
              className="textarea"
              defaultValue={workspace.companyDescription}
              placeholder="Describe your company, services, markets, and positioning..."
              onBlur={(e) => void onUpdateWorkspace({ companyDescription: e.target.value })}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="settings-website">Website</label>
              <input id="settings-website" className="input" defaultValue={workspace.companyWebsite} placeholder="https://yourcompany.com" onBlur={(e) => void onUpdateWorkspace({ companyWebsite: e.target.value })} />
            </div>
            <div className="field">
              <label>Contact / Leadership</label>
              <input className="input" defaultValue={workspace.companyContact} placeholder="Founder name or email" onBlur={(e) => void onUpdateWorkspace({ companyContact: e.target.value })} />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Language</label>
              <select className="select" value={workspace.language} onChange={(e) => void onUpdateWorkspace({ language: e.target.value as LanguageCode })}>
                <option value="en">English</option>
                <option value="ur">اردو (Urdu · RTL)</option>
                <option value="ur-Latn">Roman Urdu</option>
              </select>
            </div>
            <div className="field">
              <label>Theme</label>
              <select className="select" value={workspace.theme} onChange={(e) => void onUpdateWorkspace({ theme: e.target.value as 'dark' | 'light' })}>
                <option value="dark">Dark Mode</option>
                <option value="light">Light Mode</option>
              </select>
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Timezone</label>
              <input className="input" aria-label="Timezone" defaultValue={workspace.timezone} onBlur={(e) => void onUpdateWorkspace({ timezone: e.target.value })} />
            </div>
            <div className="field">
              <label>Hourly Rate (USD)</label>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                defaultValue={workspace.hourlyRateUsd}
                onBlur={(e) => {
                  const val = e.target.valueAsNumber;
                  if (!Number.isFinite(val) || val < 0) {
                    setSettingsError('Hourly rate must be a non-negative number.');
                    e.target.value = String(workspace.hourlyRateUsd);
                    return;
                  }
                  if (val !== workspace.hourlyRateUsd) {
                    void onUpdateWorkspace({ hourlyRateUsd: val });
                  }
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={workspace.autostartEnabled} onChange={(e) => void onUpdateWorkspace({ autostartEnabled: e.target.checked })} />
              <span>Launch on Windows startup (optional)</span>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={workspace.minimizeToTray} onChange={(e) => void onUpdateWorkspace({ minimizeToTray: e.target.checked })} />
              <span>Minimize to system tray on window close</span>
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={workspace.notificationsEnabled} onChange={(e) => void onUpdateWorkspace({ notificationsEnabled: e.target.checked })} />
              <span>Desktop notifications (zero client text on lock screen)</span>
            </label>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Scheduling Preferences (Manual Execution Only)</h3>
          <p className="muted">{scheduleStatus?.sleepWarning}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10, fontSize: 13 }}>
            <div><strong>Active Scheduler:</strong> {scheduleStatus?.activeScheduler}</div>
            <div><strong>Preferred Slot:</strong> <span className="mono">{scheduleStatus?.nextRunLabel}</span></div>
            <div><strong>Last Successful Run:</strong> <span className="mono">{scheduleStatus?.lastSuccessfulRun || 'None yet'}</span></div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <input type="checkbox" checked={workspace.scheduleEnabled} onChange={(e) => void onUpdateWorkspace({ scheduleEnabled: e.target.checked })} />
            <span>Save preferred daily time ({workspace.scheduleTime} {workspace.scheduleTimezone}) — manual launch only in Community Preview</span>
          </label>
          <div className="field">
            <label>Catch-up Policy on Wake</label>
            <select className="select" value={workspace.catchUpPolicy} onChange={(e) => void onUpdateWorkspace({ catchUpPolicy: e.target.value as WorkspaceRecord['catchUpPolicy'] })}>
              <option value="single_catchup">Reconcile missed runs at most once</option>
              <option value="skip_missed">Skip missed runs until next scheduled time</option>
            </select>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Security Posture & Offline Update Controls</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Offline Mode (Live Updates on HOLD) · Local manifest verification only · Strictly sandboxed local execution
            </p>
          </div>
          <span className="pill pill-ok">{securityStatus?.licenseTier || 'community_preview'}</span>
        </div>

        <div className="security-grid">
          <div className="security-item">
            <span className="muted">Renderer Isolation</span>
            <strong>{securityStatus?.sandboxEnabled && securityStatus?.contextIsolation ? 'Sandbox + Context Isolation ON' : 'Checking...'}</strong>
          </div>
          <div className="security-item">
            <span className="muted">Content Security Policy</span>
            <strong>{securityStatus?.strictCspEnabled ? 'Strict CSP · Zero Remote Scripts' : 'Checking...'}</strong>
          </div>
          <div className="security-item">
            <span className="muted">Credential Encryption</span>
            <strong>{securityStatus?.osEncryptionAvailable ? securityStatus.osEncryptionEngine : 'Session Memory Fallback'}</strong>
          </div>
          <div className="security-item">
            <span className="muted">Hardware & Permissions</span>
            <strong>{securityStatus?.permissionLockdown && securityStatus?.deviceAccessBlocked ? 'Camera/Mic/USB/Webview Blocked' : 'Checking...'}</strong>
          </div>
        </div>

        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <strong>Automatic Updates ({updaterState?.platform || securityStatus?.platform || 'desktop'})</strong>
              <div className="muted" style={{ marginTop: 2 }}>{updaterState?.message || 'Ready to check for verified updates.'}</div>
              {updaterState?.installCommand && (
                <div className="mono" style={{ marginTop: 6, padding: '6px 10px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6 }}>
                  {updaterState.installCommand}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {onCheckUpdates && (
                <button className="btn btn-primary btn-sm" onClick={() => void onCheckUpdates()}>
                  Check for Updates
                </button>
              )}
              {updaterState?.status === 'available' && onDownloadUpdate && (
                <button className="btn btn-primary btn-sm" onClick={() => void onDownloadUpdate()}>
                  Download v{updaterState.latestVersion}
                </button>
              )}
              {updaterState?.status === 'ready_to_install' && onInstallUpdate && (
                <button className="btn btn-primary btn-sm" onClick={() => void onInstallUpdate()}>
                  {updaterState.installCommand ? 'Open Package Folder' : 'Install & Restart'}
                </button>
              )}
              {updaterState?.releaseNotesUrl && onOpenExternal && (
                <button className="btn btn-sm" onClick={() => onOpenExternal(updaterState.releaseNotesUrl!)}>
                  Release Notes
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Keyboard Shortcuts & Navigation</h3>
        <div className="security-grid" style={{ marginTop: 0 }}>
          <div className="security-item"><span className="muted">Go Back / Forward</span><strong><span className="kbd">Alt+←</span> / <span className="kbd">Alt+→</span></strong></div>
          <div className="security-item"><span className="muted">Focus Chat Composer</span><strong><span className="kbd">Ctrl+K</span></strong></div>
          <div className="security-item"><span className="muted">Switch Views Quickly</span><strong><span className="kbd">Ctrl+1</span> – <span className="kbd">Ctrl+6</span></strong></div>
          <div className="security-item"><span className="muted">Send / New Line</span><strong><span className="kbd">Enter</span> / <span className="kbd">Shift+Enter</span></strong></div>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Data Storage, Backup & Deletion</h3>
        <div className="muted mono" style={{ marginBottom: 10 }}>
          App Version: v{appVersion} · Platform: {securityStatus?.platform || 'desktop'}/{securityStatus?.arch || 'x64'} · Local Data Directory: {userDataPath}
        </div>
        <div className="muted" style={{ marginBottom: 12, fontSize: 12, lineHeight: 1.5 }}>
          <strong>Open-Source Licenses &amp; Attribution:</strong> Nexora AI Community Preview is licensed under Apache-2.0 (see bundled <code>LICENSE</code>, <code>NOTICE</code>, and <code>COMMUNITY_LICENSE_SCOPE.md</code>). This software uses libraries from the FFmpeg project (official Electron 45.8.2 Chromium non-proprietary build without H.264/AAC) under the LGPLv2.1. See bundled <code>THIRD_PARTY_NOTICES.md</code> and <code>LICENSES.chromium.html</code> for full license texts, third-party credits, and corresponding source availability.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => void onBackup()}>Create Verified SQLite Backup</button>
          <button className="btn" onClick={() => void onUpdateWorkspace({ onboardingCompleted: false, onboardingStep: 0 })}>Reopen Setup Wizard</button>
          {!confirmDelete ? (
            <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete Local Workspace Data...</button>
          ) : (
            <button className="btn btn-danger" onClick={() => { setConfirmDelete(false); void onDeleteWorkspaceData(); }}>Confirm Permanent Local Data Wipe</button>
          )}
        </div>
      </div>
    </div>
  );
};
