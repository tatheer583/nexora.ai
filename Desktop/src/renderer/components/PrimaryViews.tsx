import { WorkspaceIcon } from './WorkspaceIcon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_TOOLS,
  type ApprovalAuditRecord,
  type ChatConversation,
  type ChatMessage,
  type ConnectorId,
  type EmployeeProfile,
  type OpportunityRecord,
  type ProposalDraft,
  type RunRecord,
  type StepStatus,
  type UserModelProfile,
  type WorkflowDefinition,
  type WorkflowStepNode,
  type WorkspaceRecord,
} from '../../shared/types';
import { chatAction } from '../../shared/chatCommands';
import { defaultLocalProfile, resolveChatChoice, selectableProfile, supportsProvider } from '../../shared/communityStatus';

export function statusPillClass(status: StepStatus | string): string {
  if (status === 'completed' || status === 'ready' || status === 'approved_manual_only' || status === 'ok') return 'pill-ok';
  if (status === 'failed' || status === 'quota_exhausted' || status === 'revoked' || status === 'rejected' || status === 'exhausted') return 'pill-danger';
  if (status === 'running' || status === 'queued' || status === 'open') return 'pill-info';
  return 'pill-warn';
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const FormattedMessage: React.FC<{ content: string }> = React.memo(({ content }) => {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // Markdown table block
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const headers = line.slice(1, -1).split('|').map((c) => c.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        rows.push(lines[i].trim().slice(1, -1).split('|').map((c) => c.trim()));
        i += 1;
      }
      blocks.push(
        <div className="table-wrap" key={`tbl-${i}`}>
          <table>
            <thead>
              <tr>{headers.map((h, hi) => <th key={hi}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci}>{renderInlineMarkdown(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`}>
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ol>,
      );
      continue;
    }

    // Bullet list
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`}>
          {items.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
        </ul>,
      );
      continue;
    }

    // Regular paragraph
    blocks.push(<p key={`p-${i}`}>{renderInlineMarkdown(line)}</p>);
    i += 1;
  }

  return <div className="msg-rich">{blocks}</div>;
});

// ==================== 1. HOME & CHAT VIEW ====================
export const ChatView: React.FC<{
  workspace: WorkspaceRecord;
  conversations: ChatConversation[];
  employees: EmployeeProfile[];
  activeConvId: string | null;
  temporaryMode: boolean;
  messages: ChatMessage[];
  runs: RunRecord[];
  pendingProposals: number;
  userModels: UserModelProfile[];
  onSelectConv: (id: string) => void;
  onCreateConv: (temporary: boolean) => Promise<void>;
  onPinConv: (id: string) => Promise<void>;
  onDeleteConv: (id: string) => Promise<void>;
  onSend: (
    text: string,
    connector: ConnectorId,
    model: string,
    userModelId?: string | null,
    attachments?: Array<{ name: string; path?: string; excerpt?: string }>,
    agentId?: string,
    onCreated?: (id: string) => void,
  ) => Promise<void>;
  onPickAttachment?: () => Promise<{ name: string; path?: string; excerpt?: string } | null>;
  onExportChat?: () => Promise<void>;
  onNavigate: (nav: 'workflow' | 'connections' | 'employees' | 'approvals' | 'knowledge' | 'colab' | 'usage') => void;
  onSendToColab: (promptText: string) => void;
  onOpenWorkflowRun: (runId: string) => void;
  onOpenExternal: (url: string) => void;
}> = ({
  workspace,
  conversations,
  employees,
  activeConvId,
  temporaryMode,
  messages,
  userModels,
  runs,
  pendingProposals,
  onSelectConv,
  onCreateConv,
  onPinConv,
  onDeleteConv,
  onSend,
  onPickAttachment,
  onExportChat,
  onNavigate,
  onSendToColab,
  onOpenWorkflowRun,
  onOpenExternal,
}) => {
  const [search, setSearch] = useState('');
  const [input, setInput] = useState('');
  type Preferences = { choice?: string; agent?: string };
  const [threads, setThreads] = useState<Record<string, Preferences>>({});
  const [panel, setPanel] = useState<'models' | 'agents' | 'help' | null>(null);
  const threadKey = activeConvId ?? 'draft';
  const prefs = threads[threadKey] ?? {};
  const activeAgents = employees.filter(e => e.active && !e.revoked && e.workspaceId === workspace.id);
  const agent = activeAgents.find(e => e.id === prefs.agent);
  const missingAgent = Boolean(prefs.agent && !agent);
  const choose = (patch: Preferences) => {
    setThreads(prev => ({ ...prev, [threadKey]: { ...prev[threadKey], ...patch } }));
    setPanel(null);
    setError('');
    composerRef.current?.focus();
  };
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Array<{ name: string; path?: string; excerpt?: string }>>([]);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const onShortcut = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        composerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  // An empty selection follows an explicitly configured local default. A
  // pinned offline choice must survive navigation, even when models are added.
  const modelOptions = useMemo(() => userModels.filter(m => m.enabled), [userModels]);
  const current = conversations.find(c => c.id === activeConvId);
  const matching = current && modelOptions.filter(m => m.connector === current.connector && m.modelId === current.model);
  const restored = !current ? '' : current.connector === 'offline_fixture' ? 'offline_fixture'
    : matching?.length === 1 ? 'um:' + matching[0].id : '__unavailable__';
  const selectedChoice = prefs.choice ?? restored;
  const { model: selectedModel, unavailable: choiceUnavailable } = resolveChatChoice(modelOptions, selectedChoice);
  // Demo runs and chat messages never count as business awaiting owner action.
  const waitingRun = runs.find(run => run.workspaceId === workspace.id && run.workflowId
    && !run.isDemoFixture && run.status === 'waiting_for_owner');
  const activeConv = current;
  const query = search.trim().toLocaleLowerCase();
  const filtered = query ? conversations.filter(c => c.title.toLocaleLowerCase().includes(query)) : conversations;
  const previousThread = useRef(activeConvId);

  useEffect(() => {
    if (previousThread.current !== activeConvId) setPanel(null);
    if (previousThread.current && previousThread.current !== activeConvId) {
      // No draft text or attachments may cross a conversation boundary.
      setInput('');
      setAttachments([]);
      setError('');
    }
    previousThread.current = activeConvId;
  }, [activeConvId]);

  async function startChat(temporary: boolean) {
    if (sending) return;
    try {
      await onCreateConv(temporary);
      setThreads(prev => ({ ...prev, draft: {} }));
      setPanel(null);
      setError('');
      setSearch('');
      setInput('');
      setAttachments([]);
    } catch (err) {
      setError(String((err as Error).message || err));
    }
  }

  const sendMessage = async () => {
    const text = input;
    const clean = text.trim();
    if (!clean || sending) return;
    const action = chatAction(clean, modelOptions, activeAgents);
    if (action.kind === 'error') { setError(action.value); return; }
    if (action.kind !== 'message') {
      setInput('');
      setError('');
      setPanel(null);
      switch (action.kind) {
        case 'models': case 'agents': case 'help': setPanel(action.kind); break;
        case 'usage': case 'connections': onNavigate(action.kind); break;
        case 'studio': onNavigate('employees'); break;
        case 'model': choose({ choice: action.value }); break;
        case 'agent': choose({ agent: action.value }); break;
      }
      return;
    }
    if (choiceUnavailable || missingAgent) return;
    setPanel(null);
    setSending(true);
    setError('');
    try {
      // A failed dispatch (for example, emergency pause) must leave the draft intact.
      await onSend(
        action.value, selectedModel?.connector ?? 'offline_fixture', selectedModel?.modelId ?? 'offline-template',
        selectedModel?.id ?? null, attachments, agent?.id,
        id => setThreads(prev => ({ ...prev, [id]: prefs, draft: {} })),
      );
      setInput((draft) => draft === text ? '' : draft);
      setAttachments((items) => items.filter((item) => !attachments.includes(item)));
    } catch (err) {
      setError(String((err as Error).message || err));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  return (
    <div className="chat-layout">
      <div className="chat-threads">
        <button className="btn btn-primary btn-sm" style={{ width: '100%' }} disabled={sending} onClick={() => void startChat(false)}>
          + New Chat
        </button>
        <input
          className="input"
          style={{ padding: '7px 10px', fontSize: 12.5 }}
          aria-label="Search chats"
          placeholder="Search chats…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {filtered.length === 0 && <div className="muted" style={{ padding: '8px 6px' }}>{query ? 'No matching chats' : 'No chats yet'}</div>}
          {filtered.map((c) => (
            <div className="thread-row" key={c.id}>
              <button
                type="button"
                className="thread-open"
                title={c.title}
                aria-current={c.id === activeConvId ? 'true' : undefined}
                disabled={sending}
                onClick={() => {
                  if (c.id === activeConvId) return;
                  setInput('');
                  setAttachments([]);
                  setError('');
                  onSelectConv(c.id);
                }}
              >
                {c.title}
              </button>
              <button
                type="button"
                className="thread-action"
                title={c.pinned ? 'Unpin' : 'Pin'}
                aria-label={(c.pinned ? 'Unpin ' : 'Pin ') + c.title}
                aria-pressed={c.pinned}
                onClick={() => void onPinConv(c.id)}
              >
                {c.pinned ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                className="thread-action"
                title="Delete chat"
                aria-label={'Delete ' + c.title}
                disabled={sending}
                onClick={() => void onDeleteConv(c.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="chat-main">
        <div className="chat-topbar">
          <strong className="thread-title" title={activeConv?.title}>{temporaryMode ? 'Temporary chat' : activeConv?.title || 'New Chat'}</strong>
          {!temporaryMode && messages.length > 0 && onExportChat && (
            <button className="btn btn-sm" onClick={() => void onExportChat()} title="Export conversation to Markdown">
              Export .md
            </button>
          )}
          <button className="btn btn-sm" onClick={() => onNavigate('connections')}>
            <WorkspaceIcon name="settings" size={15} /> Models
          </button>
        </div>

        <div className="chat-messages">
          {messages.length === 0 && (
            <div className="empty-chat-shell">
              <h2 className="empty-chat-title">{temporaryMode ? 'Start a temporary chat' : 'What would you like to work on?'}</h2>
              <p className="chat-intro">
                {temporaryMode ? 'Messages here stay out of your saved chat history.'
                  : selectedModel ? 'Model selected. Check access in Connections.'
                  : 'Use offline templates for drafts, or choose a connected model for generated replies.'}
              </p>
              {!temporaryMode && (pendingProposals > 0 || waitingRun) && (
                <div className="review-queue" aria-label="Waiting for your review" role="group">
                  {pendingProposals > 0 && (
                    <button type="button" onClick={() => onNavigate('approvals')}>
                      <WorkspaceIcon name="approvals" /> {pendingProposals} {pendingProposals === 1 ? 'proposal needs' : 'proposals need'} review
                      <WorkspaceIcon name="next" size={15} />
                    </button>
                  )}
                  {waitingRun && (
                    <button type="button" onClick={() => onOpenWorkflowRun(waitingRun.id)}>
                      <WorkspaceIcon name="workflow" />
                      <span>Review workflow · {waitingRun.instruction || 'Waiting for approval'}</span>
                      <WorkspaceIcon name="next" size={15} />
                    </button>
                  )}
                </div>
              )}
              <div className="action-grid">
                <button type="button" className="action-card" onClick={() => onNavigate('workflow')}>
                  <WorkspaceIcon name="workflow" size={20} />
                  <span>Start a workflow</span>
                </button>
                <button type="button" className="action-card" onClick={() => onNavigate('knowledge')}>
                  <WorkspaceIcon name="knowledge" size={20} />
                  <span>Workspace knowledge</span>
                </button>
                <button type="button" className="action-card" onClick={() => onNavigate('colab')}>
                  <WorkspaceIcon name="colab" size={20} />
                  <span>Colab JSON files</span>
                </button>
              </div>
              <details className="chat-guide">
                <summary>How to get started</summary>
                <ol>
                  <li>Add your own business details to the workspace in Settings.</li>
                  <li>Choose a workflow or draft a message below. Offline replies use built-in templates.</li>
                  <li>Check the sources and review proposals in Approvals. You send them yourself.</li>
                </ol>
              </details>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`msg-bubble ${m.role === 'owner' ? 'msg-owner' : 'msg-assistant'}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 12, color: m.role === 'owner' ? 'var(--text)' : 'var(--muted)' }}>
                  {m.role === 'owner' ? 'You' : m.employeeName || 'Nexora AI'}
                </strong>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {m.partial && <span className="pill pill-warn">Paused</span>}
                  {m.role === 'assistant' && (
                    <button
                      className="btn btn-sm"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      onClick={async () => {
                        try {
                          setError('');
                          await navigator.clipboard.writeText(m.content);
                          setCopiedMsgId(m.id);
                          setTimeout(() => setCopiedMsgId((prev) => (prev === m.id ? null : prev)), 1500);
                        } catch {
                          setError('Clipboard unavailable. Select the reply text and copy it manually.');
                        }
                      }}
                    >
                      {copiedMsgId === m.id ? 'Copied' : 'Copy'}
                    </button>
                  )}
                  {!temporaryMode && m.runId && m.role === 'assistant' && (
                    <button className="btn btn-sm" style={{ padding: '2px 7px', fontSize: 11 }} onClick={() => onOpenWorkflowRun(m.runId!)}>
                      Workflow →
                    </button>
                  )}
                </div>
              </div>
              <FormattedMessage content={m.content} />
              {m.evidenceLinks && m.evidenceLinks.length > 0 && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="muted" style={{ fontWeight: 600 }}>Sources</span>
                  {m.evidenceLinks.map((ev, i) => (
                    <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <a
                        href="#"
                        style={{ color: 'var(--info)' }}
                        onClick={(e) => {
                          e.preventDefault();
                          if (ev.url.startsWith('https://')) onOpenExternal(ev.url);
                        }}
                      >
                        {ev.title}
                      </a>
                      <span className="muted mono">{ev.note}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <form className="chat-composer" onSubmit={handleSubmit}>
          {error && (
            <div role="alert" className="banner banner-danger" style={{ marginBottom: 8 }}>
              <span>{error}</span>
              {/External requests are off|Add the API key|Connections/i.test(error) && (
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('connections')}>
                  Open Connections
                </button>
              )}
            </div>
          )}
          {choiceUnavailable && (
            <div className="banner banner-warn" role="alert">
              The selected model is unavailable. Choose another model or Offline Mode to keep working.
            </div>
          )}
          {panel && (
            <div className="chat-commands" role="group" aria-label="Chat commands">
              <div className="command-heading">
                <strong>{panel === 'models' ? 'Model for this chat' : panel === 'agents' ? 'Agent for this chat' : 'Chat shortcuts'}</strong>
                <button type="button" className="btn btn-sm" onClick={() => setPanel(null)} aria-label="Close commands">×</button>
              </div>
              {panel === 'help' && <>
                <button type="button" onClick={() => setPanel('models')}><code>/model</code> Switch model</button>
                <button type="button" onClick={() => setPanel('agents')}><code>/agent</code> Choose or create an agent</button>
                <button type="button" onClick={() => { setPanel(null); onNavigate('usage'); }}><code>/usage</code> View workspace usage</button>
              </>}
              {panel === 'models' && <>
                <button type="button" onClick={() => choose({ choice: '' })}>Follow workspace default</button>
                <button type="button" onClick={() => choose({ choice: 'offline_fixture' })}>Offline Mode · templates</button>
                {modelOptions.filter(selectableProfile).map(m => (
                  <button type="button" key={m.id} aria-pressed={selectedModel?.id === m.id}
                    onClick={() => choose({ choice: 'um:' + m.id })}>{m.label} · {m.modelId} · {m.baseUrl || m.connector}</button>
                ))}
                <button type="button" onClick={() => { setPanel(null); onNavigate('connections'); }}>+ Add or manage models</button>
              </>}
              {panel === 'agents' && <>
                <button type="button" onClick={() => choose({ agent: '' })}>No pinned agent · use @mentions</button>
                <button type="button" onClick={() => { setPanel(null); onNavigate('employees'); }}>+ Create or manage agents</button>
                {activeAgents.map(e => (
                  <button type="button" key={e.id} aria-pressed={agent?.id === e.id}
                    onClick={() => choose({ agent: e.id })}>{e.name} · {e.roleLabel}</button>
                ))}
              </>}
            </div>
          )}
          {prefs.agent && <div className="command-heading">
            <span role="status">{agent ? 'Pinned agent · ' + agent.name : 'Agent unavailable. Choose another with /agent.'}</span>
            <button type="button" className="btn btn-sm" disabled={sending} onClick={() => choose({ agent: '' })}>Unpin</button>
          </div>}
          <div className="composer-box">
            {attachments.length > 0 && (
              <div className="tag-strip" style={{ marginBottom: 0 }}>
                {attachments.map((att, idx) => (
                  <span key={`${att.name}-${idx}`} className="tag-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>📎 {att.name}</span>
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <textarea
              ref={composerRef}
              className="composer-textarea"
              aria-label="Message Nexora"
              placeholder={selectedModel ? "Message your model…" : "Describe what you need to draft…"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && panel) { setPanel(null); return; }
                if (e.key === 'Escape' && input) {
                  setInput('');
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
            />
            <div className="composer-bar">
              <div className="composer-controls">
                <button type="button" className="btn btn-sm" aria-label="Chat shortcuts" title="/model · /agent · /usage"
                  aria-expanded={!!panel} disabled={sending} onClick={() => setPanel(panel ? null : 'help')}>/</button>
                <select
                  className="select-compact"
                  aria-label="Chat model"
                  value={choiceUnavailable ? '__unavailable__' : selectedModel ? 'um:' + selectedModel.id : 'offline_fixture'}
                  onChange={(e) => {
                    if (e.target.value === '__manage__') {
                      onNavigate('connections');
                      return;
                    }
                    choose({ choice: e.target.value });
                  }}
                >
                  {choiceUnavailable && <option disabled value="__unavailable__">Choose a model…</option>}
                  <option value="offline_fixture">Offline Mode</option>
                  {modelOptions.map(m => (
                    <option key={m.id} value={'um:' + m.id} disabled={!selectableProfile(m)}>
                      {m.label} · {m.modelId}{!supportsProvider(m.connector) ? ' (HOLD)' : !selectableProfile(m) ? ' (key needed)' : ''}
                    </option>
                  ))}
                  <option value="__manage__">+ Add or Remove Models...</option>
                </select>
                <button
                  type="button"
                  className={`btn btn-sm ${temporaryMode ? 'btn-primary' : ''}`}
                  style={{ padding: '4px 9px' }}
                  title="Temporary chat is not saved to SQLite"
                  disabled={sending}
                  aria-pressed={temporaryMode}
                  onClick={() => void startChat(!temporaryMode)}
                >
                  {temporaryMode ? 'Temp ON' : 'Temp'}
                </button>
                {onPickAttachment && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '4px 9px' }}
                    title="Attach a local text, Markdown, JSON, CSV, or code file (max 64 KB)"
                    onClick={async () => {
                      setError('');
                      try {
                        const att = await onPickAttachment();
                        if (att) setAttachments((prev) => [...prev.slice(-3), att]);
                      } catch (err) {
                        setError(String((err as Error).message || err));
                      }
                    }}
                  >
                    <WorkspaceIcon name="attach" size={14} /> Attach
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '4px 9px' }}
                  title={temporaryMode ? 'Temporary drafts stay in this chat' : 'Open your text in a local JSON job draft. Nothing is uploaded.'}
                  disabled={temporaryMode || !input.trim()}
                  onClick={() => onSendToColab(input.trim())}
                >
                  <WorkspaceIcon name="colab" size={14} /> Draft JSON
                </button>
              </div>
              <button className="btn btn-primary btn-sm send-message" type="submit" disabled={sending || !input.trim() || ((choiceUnavailable || missingAgent) && !input.trimStart().startsWith('/'))}>
                {sending ? 'Sending…' : <>Send <WorkspaceIcon name="send" size={15} /></>}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

// ==================== 2. WORKFLOW VISUALIZER & GUIDED WORKFLOW BUILDER ====================
const WORKFLOW_TEMPLATES = [
  {
    id: 'client_proposal',
    name: 'Client Research & Proposal',
    desc: 'Research leads, verify fit, draft a proposal, and pause for your approval.',
    steps: [
      { kind: 'trigger' as const, title: 'Start Request', toolName: '' },
      { kind: 'employee' as const, title: 'Research & Verify Sources', toolName: 'research.search' },
      { kind: 'employee' as const, title: 'Draft Private Proposal', toolName: 'proposals.draft' },
      { kind: 'approval' as const, title: 'Owner Approval Gate', toolName: '' },
    ],
  },
  {
    id: 'project_delivery',
    name: 'Project Delivery Checklist',
    desc: 'Scope deliverables, verify quality evidence, and prepare client handoff.',
    steps: [
      { kind: 'trigger' as const, title: 'Project Confirmed', toolName: '' },
      { kind: 'employee' as const, title: 'Verify Requirements & Evidence', toolName: 'research.verify_evidence' },
      { kind: 'approval' as const, title: 'Owner Delivery Sign-Off', toolName: '' },
    ],
  },
  {
    id: 'daily_ops',
    name: 'Daily Operations Brief',
    desc: 'Collect updates, summarize blockers, and stage actions for review.',
    steps: [
      { kind: 'trigger' as const, title: 'Manual / Daily Trigger', toolName: '' },
      { kind: 'employee' as const, title: 'Compile Status Summary', toolName: 'research.verify_evidence' },
      { kind: 'approval' as const, title: 'Owner Review Gate', toolName: '' },
    ],
  },
];

export const WorkflowView: React.FC<{
  workspace: WorkspaceRecord;
  runs: RunRecord[];
  workflows: WorkflowDefinition[];
  employees: EmployeeProfile[];
  userModels: UserModelProfile[];
  selectedRunId: string | null;
  onSelectRun: (id: string) => void;
  onRunWorkflow: (workflowId: string, inputPrompt: string, userModelId: string | null) => Promise<RunRecord>;
  onResumeRun: (runId: string, approvalNote: string, userModelId: string | null) => Promise<RunRecord>;
  onExportRun: (runId: string) => Promise<void>;
  onCancelRun: (id: string) => Promise<void>;
  onSaveWorkflow: (wf: Partial<WorkflowDefinition> & { name: string; description: string; triggerType: WorkflowDefinition['triggerType']; nodes: WorkflowStepNode[] }) => Promise<void>;
  onRunDubaiDemo: () => Promise<void>;
}> = ({
  workspace,
  runs,
  workflows,
  employees,
  userModels,
  selectedRunId,
  onSelectRun,
  onRunWorkflow,
  onResumeRun,
  onExportRun,
  onCancelRun,
  onSaveWorkflow,
  onRunDubaiDemo,
}) => {
  const activeRun = runs.find((r) => r.id === selectedRunId) || runs[0] || null;
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [builderMode, setBuilderMode] = useState(runs.length === 0);
  const [runWfId, setRunWfId] = useState<string>(workflows[0]?.id || '');
  const [runObjective, setRunObjective] = useState('');
  const [runModelId, setRunModelId] = useState<string>(defaultLocalProfile(userModels)?.id ?? '');
  const [runningWf, setRunningWf] = useState(false);
  const [approvalNote, setApprovalNote] = useState('');

  const activeStep = activeRun?.steps.find((s) => s.id === selectedStepId) || activeRun?.steps[0] || null;

  const activeWf = workflows.find((w) => w.id === runWfId) || workflows[0];
  const [wfName, setWfName] = useState(activeWf?.name || 'Custom Business Workflow');
  const [wfDesc, setWfDesc] = useState(activeWf?.description || 'Guided step-by-step workflow.');
  const [wfNodes, setWfNodes] = useState<WorkflowStepNode[]>(activeWf?.nodes || []);
  const [wfMsg, setWfMsg] = useState('');
  const [savingWf, setSavingWf] = useState(false);

  React.useEffect(() => {
    if (!activeWf) return;
    setWfName(activeWf.name);
    setWfDesc(activeWf.description);
    setWfNodes(activeWf.nodes);
  }, [activeWf?.id, activeWf?.version]);

  const removeBuilderNode = (removeId: string) => {
    setWfNodes((prev) => {
      const removed = prev.find((x) => x.id === removeId);
      const fallbackDeps = removed?.dependsOn ?? [];
      return prev
        .filter((x) => x.id !== removeId)
        .map((node, idx) => {
          const nextDeps = Array.from(
            new Set(
              (node.dependsOn ?? [])
                .flatMap((dep) => (dep === removeId ? fallbackDeps : [dep]))
                .filter((dep) => dep !== node.id && dep !== removeId),
            ),
          );
          return { ...node, order: idx + 1, dependsOn: nextDeps };
        });
    });
  };

  const applyTemplate = (tpl: (typeof WORKFLOW_TEMPLATES)[number]) => {
    const built: WorkflowStepNode[] = [];
    for (let idx = 0; idx < tpl.steps.length; idx++) {
      const s = tpl.steps[idx];
      const prev = built[idx - 1];
      const emp = s.kind === 'employee'
        ? employees.find((e) => s.toolName && e.allowedTools.includes(s.toolName)) || employees[0]
        : undefined;
      built.push({
        id: `n_${tpl.id}_${idx + 1}`,
        order: idx + 1,
        kind: s.kind,
        title: s.title,
        employeeId: emp?.id,
        employeeName: emp?.name,
        toolName: s.toolName || undefined,
        connector: 'offline_fixture',
        requestedModel: 'offline-template',
        executionHost: 'Local Desktop',
        dependsOn: prev ? [prev.id] : [],
        requiresApproval: s.kind === 'approval',
        status: 'queued',
      });
    }
    setWfName(tpl.name);
    setWfDesc(tpl.desc);
    setWfNodes(built);
    setBuilderMode(true);
    setWfMsg(`Loaded "${tpl.name}" template. Click Save Workflow when ready.`);
  };

  const addBuilderNode = () => {
    const prev = wfNodes[wfNodes.length - 1];
    const emp = employees[0];
    setWfNodes([
      ...wfNodes,
      {
        id: `n_${Date.now().toString(36)}`,
        order: wfNodes.length + 1,
        kind: 'employee',
        title: `Step ${wfNodes.length + 1}: Review & Verify`,
        employeeId: emp?.id,
        employeeName: emp?.name,
        toolName: emp?.allowedTools[0] || 'research.verify_evidence',
        connector: 'offline_fixture',
        requestedModel: 'offline-template',
        executionHost: 'Local Desktop',
        dependsOn: prev ? [prev.id] : [],
        status: 'queued',
      },
    ]);
  };

  const handleSaveWf = async () => {
    if (savingWf) return;
    setSavingWf(true);
    setWfMsg('');
    try {
      await onSaveWorkflow({
        id: activeWf?.id,
        name: wfName.trim() || 'Custom Business Workflow',
        description: wfDesc.trim(),
        triggerType: activeWf?.triggerType || 'manual',
        enabled: activeWf?.enabled || false,
        maxDepth: workspace.maxDelegationDepth,
        maxRetries: workspace.maxRetries,
        nodes: wfNodes.map((n, idx) => ({ ...n, order: idx + 1 })),
      });
      setWfMsg('Workflow validated and saved.');
    } catch (err) {
      setWfMsg(`Validation rejected: ${String((err as Error).message || err)}`);
    } finally {
      setSavingWf(false);
    }
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h2 className="card-title">Guided Workflows & Run Inspector</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            Pick a starter template or inspect step-by-step runs. Every external action waits for your approval.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${!builderMode ? 'btn-primary' : ''}`} onClick={() => setBuilderMode(false)}>Run History</button>
          <button className={`btn btn-sm ${builderMode ? 'btn-primary' : ''}`} onClick={() => setBuilderMode(true)}>Workflow Builder</button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              setWfMsg('');
              try {
                await onRunDubaiDemo();
                setBuilderMode(false);
              } catch (err) {
                setWfMsg(String((err as Error)?.message || 'Could not run offline demo.'));
              }
            }}
          >
            Try Offline Demo
          </button>
        </div>
      </div>

      <div className="template-grid">
        {WORKFLOW_TEMPLATES.map((tpl) => (
          <button key={tpl.id} type="button" className="template-card" onClick={() => applyTemplate(tpl)}>
            <span className="action-card-title">{tpl.name}</span>
            <span className="action-card-sub">{tpl.desc}</span>
          </button>
        ))}
      </div>

      {/* Direct Multi-Step Workflow Runner */}
      {workflows.length > 0 && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Select workflow"
              className="select"
              style={{ width: 220 }}
              value={activeWf?.id || ''}
              onChange={(e) => setRunWfId(e.target.value)}
            >
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.nodes.length} steps)</option>
              ))}
            </select>
            <select
              aria-label="Select workflow execution mode"
              className="select"
              style={{ width: 200 }}
              value={runModelId}
              onChange={(e) => setRunModelId(e.target.value)}
            >
              <option value="">Offline Structured Mode</option>
              {userModels.filter((m) => m.enabled).map((m) => (
                <option key={m.id} value={m.id} disabled={!selectableProfile(m)}>
                  {m.label} · {m.modelId}{!supportsProvider(m.connector) ? ' (HOLD)' : !selectableProfile(m) ? ' (key needed)' : ''}
                </option>
              ))}
            </select>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              value={runObjective}
              onChange={(e) => setRunObjective(e.target.value)}
              placeholder="Enter task objective to execute through all workflow steps..."
            />
            <button
              className="btn btn-primary"
              disabled={runningWf || !activeWf}
              onClick={async () => {
                if (!activeWf) return;
                setRunningWf(true);
                setWfMsg('');
                try {
                  await onRunWorkflow(activeWf.id, runObjective.trim() || `Execute ${activeWf.name}`, runModelId || null);
                  setBuilderMode(false);
                } catch (err) {
                  setWfMsg(`Run failed: ${String((err as Error).message || err)}`);
                } finally {
                  setRunningWf(false);
                }
              }}
            >
              {runningWf ? 'Running...' : '▶ Run Workflow'}
            </button>
          </div>
          {wfMsg && !builderMode && <div className="muted" style={{ marginTop: 8, color: 'var(--warn)' }}>{wfMsg}</div>}
        </div>
      )}

      {!builderMode ? (
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="muted">Run:</label>
              <select className="select" style={{ width: 320 }} value={activeRun?.id || ''} onChange={(e) => onSelectRun(e.target.value)}>
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.status} · {r.isDemoFixture ? '[DEMO] ' : ''}{r.instruction.slice(0, 48)}
                  </option>
                ))}
              </select>
              {activeRun && <span className={`pill ${statusPillClass(activeRun.status)}`}>{activeRun.status}</span>}
            </div>
            {activeRun && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-sm"
                  disabled={runningWf}
                  onClick={async () => {
                    setWfMsg('');
                    try { await onExportRun(activeRun.id); }
                    catch (err) { setWfMsg(`Export failed: ${String((err as Error).message || err)}`); }
                  }}
                >
                  Export .md
                </button>
                <button
                  className="btn btn-danger btn-sm"
                  disabled={runningWf || ['completed', 'cancelled', 'failed', 'revoked'].includes(activeRun.status)}
                  onClick={async () => {
                    setWfMsg('');
                    try { await onCancelRun(activeRun.id); }
                    catch (err) { setWfMsg(`Cancel failed: ${String((err as Error).message || err)}`); }
                  }}
                >
                  Cancel Run
                </button>
              </div>
            )}
          </div>

          {activeRun?.status === 'waiting_for_owner' && !activeRun.isDemoFixture && Boolean(activeRun.workflowId) && (
            <div className="banner banner-warn" style={{ marginBottom: 12 }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <strong>Owner Approval Gate Reached:</strong> Review the upstream step outputs below, then approve to run remaining steps.
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="input"
                  style={{ width: 200, padding: '5px 8px', fontSize: 12 }}
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  placeholder="Optional approval note..."
                />
                <button
                  className="btn btn-primary btn-sm"
                  disabled={runningWf}
                  onClick={async () => {
                    setRunningWf(true);
                    setWfMsg('');
                    try {
                      await onResumeRun(activeRun.id, approvalNote.trim() || 'Approved by owner', runModelId || null);
                      setApprovalNote('');
                    } catch (err) {
                      setWfMsg(`Resume failed: ${String((err as Error).message || err)}`);
                    } finally {
                      setRunningWf(false);
                    }
                  }}
                >
                  ✓ Approve &amp; Continue
                </button>
              </div>
            </div>
          )}

          {!activeRun ? (
            <p className="muted" style={{ margin: 0 }}>No runs recorded yet. Pick a workflow template above or run a chat task.</p>
          ) : (
            <>
              <div className="wf-graph">
                {activeRun.steps.map((st, idx) => (
                  <React.Fragment key={st.id}>
                    {idx > 0 && <div className="wf-arrow" aria-hidden="true">→</div>}
                    <button
                      type="button"
                      aria-pressed={activeStep?.id === st.id}
                      className={`wf-node ${activeStep?.id === st.id ? 'selected' : ''}`}
                      onClick={() => setSelectedStepId(st.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, gap: 6 }}>
                        <span className="mono muted">#{st.order}</span>
                        <span className={`pill ${statusPillClass(st.status)}`}>{st.status}</span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{st.title}</div>
                      <div className="muted">{st.employeeName || 'Owner Gate'}</div>
                      <div className="muted mono" style={{ marginTop: 4 }}>
                        {st.actualModel || st.requestedModel || 'local'}
                      </div>
                    </button>
                  </React.Fragment>
                ))}
              </div>

              {activeStep && (
                <div className="card" style={{ background: 'var(--bg)', marginTop: 10 }}>
                  <div className="card-header">
                    <h3 className="card-title">{activeStep.title}</h3>
                    <span className={`pill ${statusPillClass(activeStep.status)}`}>{activeStep.status}</span>
                  </div>
                  <div className="grid-3">
                    <div><span className="muted">Owner / Role:</span> <strong>{activeStep.employeeName || 'Owner'}</strong></div>
                    <div><span className="muted">Tool:</span> <strong className="mono">{activeStep.toolName || activeStep.kind}</strong></div>
                    <div><span className="muted">Model:</span> <strong className="mono">{activeStep.actualModel || activeStep.requestedModel || 'local'}</strong></div>
                  </div>
                  {activeStep.permissionRequest && (
                    <div className="banner banner-warn" style={{ marginTop: 10 }}>
                      <span>{activeStep.permissionRequest}</span>
                    </div>
                  )}
                  {activeStep.output && (
                    <div style={{ marginTop: 10 }}>
                      <pre className="mono" style={{ whiteSpace: 'pre-wrap', background: 'var(--surface)', padding: 10, borderRadius: 7, border: '1px solid var(--border)', margin: 0 }}>{activeStep.output}</pre>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Workflow Builder (v{activeWf?.version || 1})</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm" disabled={savingWf} onClick={addBuilderNode}>+ Add Step</button>
              <button className="btn btn-primary btn-sm" disabled={savingWf || wfNodes.length === 0} onClick={() => void handleSaveWf()}>
                {savingWf ? 'Saving…' : 'Save Workflow'}
              </button>
            </div>
          </div>
          {wfMsg && <div className={`banner ${wfMsg.startsWith('Validation rejected') ? 'banner-danger' : 'banner-ok'}`}>{wfMsg}</div>}
          <div className="grid-2">
            <div className="field">
              <label>Workflow Name</label>
              <input className="input" value={wfName} onChange={(e) => setWfName(e.target.value)} />
            </div>
            <div className="field">
              <label>Description</label>
              <input className="input" value={wfDesc} onChange={(e) => setWfDesc(e.target.value)} />
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Kind</th>
                  <th>Title</th>
                  <th>Assigned Employee</th>
                  <th>Tool</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {wfNodes.map((n, i) => (
                  <tr key={n.id}>
                    <td className="mono">{i + 1}</td>
                    <td>
                      <select
                        className="select"
                        value={n.kind}
                        onChange={(e) => {
                          const copy = [...wfNodes];
                          copy[i] = { ...n, kind: e.target.value as WorkflowStepNode['kind'] };
                          setWfNodes(copy);
                        }}
                      >
                        {['trigger', 'employee', 'tool', 'condition', 'approval', 'retry', 'transform', 'destination'].map((k) => (
                          <option key={k} value={k}>{k}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        className="input"
                        value={n.title}
                        onChange={(e) => {
                          const copy = [...wfNodes];
                          copy[i] = { ...n, title: e.target.value };
                          setWfNodes(copy);
                        }}
                      />
                    </td>
                    <td>
                      <select
                        className="select"
                        value={n.employeeId || ''}
                        onChange={(e) => {
                          const emp = employees.find((x) => x.id === e.target.value);
                          const copy = [...wfNodes];
                          copy[i] = { ...n, employeeId: emp?.id, employeeName: emp?.name };
                          setWfNodes(copy);
                        }}
                      >
                        <option value="">(Owner Gate)</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>{emp.name}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="select"
                        value={n.toolName || ''}
                        onChange={(e) => {
                          const copy = [...wfNodes];
                          copy[i] = { ...n, toolName: e.target.value };
                          setWfNodes(copy);
                        }}
                      >
                        <option value="">(None)</option>
                        {ALL_TOOLS.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </td>
                    <td>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => removeBuilderNode(n.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== 3. APPROVALS VIEW ====================
export const ApprovalsView: React.FC<{
  proposals: ProposalDraft[];
  opportunities: OpportunityRecord[];
  audit: ApprovalAuditRecord[];
  initialSelectedId?: string | null;
  onEditProposal: (id: string, patch: { body: string; estimatedPriceUsd: number; expectedVersion: number }) => Promise<void>;
  onDecide: (id: string, version: number, decision: 'approved' | 'rejected' | 'snoozed', note: string) => Promise<void>;
  onCopyApproved: (id: string) => Promise<void>;
  onExportApproved?: (id: string) => Promise<string | null>;
}> = ({ proposals, opportunities, audit, initialSelectedId, onEditProposal, onDecide, onCopyApproved, onExportApproved }) => {
  const [selectedId, setSelectedId] = useState(() =>
    (initialSelectedId && proposals.some((p) => p.id === initialSelectedId) ? initialSelectedId : null) ??
    proposals.find(p => p.status === 'pending_approval' && !p.isDemoFixture)?.id ??
    proposals[0]?.id ?? '',
  );
  React.useEffect(() => {
    if (initialSelectedId && proposals.some((p) => p.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId, proposals]);
  const active = proposals.find((p) => p.id === selectedId) || proposals[0] || null;
  const opp = active ? opportunities.find((o) => o.id === active.opportunityId) || null : null;

  const [editBody, setEditBody] = useState<string>(active?.body || '');
  const [editPrice, setEditPrice] = useState<string>(String(active?.estimatedPriceUsd ?? 0));
  const [note, setNote] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const inFlight = useRef(false);

  async function review(action: () => Promise<void>, success: string, clearNote = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setReviewBusy(true);
    setStatusMsg('');
    setActionError('');
    try {
      await action();
      if (clearNote) setNote('');
      setStatusMsg(success);
    } catch (err) {
      setActionError(String((err as Error).message || err));
    } finally {
      inFlight.current = false;
      setReviewBusy(false);
    }
  }

  React.useEffect(() => {
    setNote('');
    if (active) {
      setEditBody(active.body);
      setEditPrice(String(active.estimatedPriceUsd));
    }
  }, [active?.id, active?.version]);

  const invalidPrice = !editPrice.trim() || !Number.isFinite(Number(editPrice)) || Number(editPrice) < 0;
  const invalidDraft = invalidPrice || !editBody.trim();
  const dirty = Boolean(active && (invalidPrice || editBody !== active.body || Number(editPrice) !== active.estimatedPriceUsd));
  const isApprovedCurrent = Boolean(active && active.status === 'approved_manual_only' && active.approvedVersion === active.version);

  return (
    <div>
      <div className="banner banner-ok">
        <span><strong>Human Approval Gate:</strong> Editing creates a new version and resets prior approval. Nothing is sent automatically.</span>
      </div>

      {statusMsg && <div role="status" className="banner banner-ok">{statusMsg}</div>}
      {actionError && <div role="alert" className="banner banner-danger">{actionError}</div>}

      {proposals.length === 0 ? (
        <div className="card">
          <h3 className="card-title">No drafts waiting for approval</h3>
          <p className="muted" style={{ marginBottom: 0 }}>Drafts generated by your workflows appear here for review before copying or exporting.</p>
        </div>
      ) : (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Source Evidence</h3>
              {active?.isDemoFixture && <span className="pill pill-warn">Demo Fixture</span>}
            </div>
            <div className="field">
              <label htmlFor="proposal-select">Proposal Draft ({proposals.length})</label>
              <select id="proposal-select" disabled={reviewBusy} className="select" value={active?.id || ''} onChange={(e) => {
                if ((dirty || note.trim()) && !window.confirm('Discard unsaved changes and the review note?')) return;
                setNote('');
                setStatusMsg('');
                setActionError('');
                setSelectedId(e.target.value);
              }}>
                {proposals.map((p) => (
                  <option key={p.id} value={p.id}>
                    v{p.version} · [{p.status}] {p.title}
                  </option>
                ))}
              </select>
            </div>
            {opp && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                <div><strong>Buyer:</strong> {opp.buyer} ({opp.country})</div>
                <div><strong>Source:</strong> <span className="mono">{opp.sourceUrl}</span></div>
                <div><strong>Deadline:</strong> <span className="mono">{opp.deadline || 'Unstated'}</span></div>
                <div><strong>Eligibility:</strong> <span className="pill pill-ok">{opp.eligibility}</span></div>
                <div><strong>Budget:</strong> {opp.budgetText}</div>
                <div><strong>Evidence:</strong><p className="muted" style={{ margin: '4px 0' }}>{opp.evidence}</p></div>
              </div>
            )}
          </div>

          {active && (
            <fieldset className="card" disabled={reviewBusy} aria-busy={reviewBusy} aria-label="Review proposal"
              onInput={() => { setStatusMsg(''); setActionError(''); }}>
              <div className="card-header">
                <h3 className="card-title">Draft (v{active.version})</h3>
                <span className={`pill ${statusPillClass(active.status)}`}>{active.status}</span>
              </div>
              <div className="field">
                <label htmlFor="proposal-price">Estimated Price (USD)</label>
                <input id="proposal-price" className="input" type="number" min={0} step="any" aria-invalid={invalidPrice} value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="proposal-text">Proposal Text</label>
                <textarea id="proposal-text" aria-invalid={!editBody.trim()} className="textarea" style={{ minHeight: 220, fontFamily: 'var(--font-mono)', fontSize: 12 }} value={editBody} onChange={(e) => setEditBody(e.target.value)} />
              </div>
              <div className="field">
                {invalidDraft && <div role="alert" className="banner banner-warn">
                  {invalidPrice ? 'Enter a price of zero or more.' : 'Enter proposal text before saving.'}
                </div>}
                <label htmlFor="proposal-note">Note for this decision (optional)</label>
                <input id="proposal-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approval note..." />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="btn"
                  disabled={!dirty || invalidDraft}
                  onClick={() => void review(
                    () => onEditProposal(active.id, {
                      expectedVersion: active.version, body: editBody, estimatedPriceUsd: Number(editPrice),
                    }),
                    `Saved v${active.version + 1}.`,
                  )}
                >
                  Save New Version
                </button>
                <button
                  className="btn btn-primary"
                  disabled={dirty || invalidDraft || isApprovedCurrent}
                  onClick={() => void review(
                    () => onDecide(active.id, active.version, 'approved', note),
                    `Approved v${active.version} for manual copy.`, true,
                  )}
                >
                  Approve v{active.version}
                </button>
                <button className="btn" disabled={!isApprovedCurrent || dirty}
                  onClick={() => void review(() => onCopyApproved(active.id), `Copied v${active.version} to clipboard.`)}>
                  Copy Approved
                </button>
                {onExportApproved && (
                  <button
                    className="btn"
                    disabled={!isApprovedCurrent || dirty}
                    onClick={async () => {
                      if (inFlight.current) return;
                      inFlight.current = true;
                      setReviewBusy(true);
                      setStatusMsg('');
                      setActionError('');
                      try {
                        const savedPath = await onExportApproved(active.id);
                        if (savedPath) {
                          setStatusMsg(`Exported approved v${active.version} to Markdown.`);
                        }
                      } catch (err) {
                        setActionError(String((err as Error).message || err));
                      } finally {
                        inFlight.current = false;
                        setReviewBusy(false);
                      }
                    }}
                  >
                    Export .md
                  </button>
                )}
                <button className="btn" disabled={dirty || active.status === 'snoozed'}
                  onClick={() => void review(() => onDecide(active.id, active.version, 'snoozed', note), 'Review snoozed.', true)}>
                  Snooze
                </button>
                <button className="btn btn-danger" disabled={dirty || active.status === 'rejected'}
                  onClick={() => void review(() => onDecide(active.id, active.version, 'rejected', note), 'Draft rejected.', true)}>
                  Reject
                </button>
              </div>
            </fieldset>
          )}
        </div>
      )}

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Approval Audit Trail</h3>
        {audit.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No decisions recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Time</th><th>Item</th><th>Version</th><th>Decision</th><th>Actor</th><th>Note</th></tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className="mono muted">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="mono">{a.itemType}:{a.itemId}</td>
                    <td className="mono">v{a.itemVersion}</td>
                    <td><span className={`pill ${statusPillClass(a.decision === 'approved' ? 'ok' : a.decision === 'invalidated' ? 'warn' : 'rejected')}`}>{a.decision}</span></td>
                    <td>{a.actor}</td>
                    <td className="muted">{a.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
