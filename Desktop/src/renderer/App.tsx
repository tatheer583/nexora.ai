import { WorkspaceIcon } from './components/WorkspaceIcon';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isValidTimeZone, type UsageSummaryReport } from '../shared/accounting';
import { getStrings } from '../shared/i18n';
import type { UpdaterState } from '../main/services/updater';
import type {
  ActivityLogEntry,
  ApprovalAuditRecord,
  ChatConversation,
  ChatMessage,
  ConnectionChecks,
  EmployeeProfile,
  FinanceEntry,
  KnowledgeDocument,
  OpportunityRecord,
  ProjectRecord,
  ProposalDraft,
  QuotaSnapshot,
  RunRecord,
  UserModelProfile,
  WorkflowDefinition,
  WorkspaceRecord,
} from '../shared/types';
import type { NexoraPreloadApi } from '../preload';
import { ActivitySettingsView, FinanceView, KnowledgeView, ProjectsView, SalesView } from './components/BusinessViews';
import { OnboardingWizard } from './components/OnboardingWizard';
import { ConnectionsView, EmployeesView, UsageView } from './components/OperationsViews';
import { DesktopTeam } from '../team-ui/Desktop';
import { ApprovalsView, ChatView, WorkflowView } from './components/PrimaryViews';

declare global {
  interface Window {
    nexora: NexoraPreloadApi;
  }
}

type NavKey =
  | 'chat'
  | 'workflow'
  | 'team'
  | 'approvals'
  | 'employees'
  | 'usage'
  | 'connections'
  | 'sales'
  | 'projects'
  | 'finance'
  | 'knowledge'
  | 'activity'
  | 'settings';

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [nav, setNav] = useState<NavKey>('chat');
  const [navHistory, setNavHistory] = useState<NavKey[]>([]);
  const [navForward, setNavForward] = useState<NavKey[]>([]);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [userDataPath, setUserDataPath] = useState('');
  const [osEncryptionAvailable, setOsEncryptionAvailable] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [userModels, setUserModels] = useState<UserModelProfile[]>([]);
  const [connectionsInitialTab, setConnectionsInitialTab] = useState<'models' | 'colab'>('models');
  const [colabDraftPrompt, setColabDraftPrompt] = useState('');
  // A deliberate chat-to-JSON handoff belongs to a single visit.
  useEffect(() => {
    if (nav !== 'connections') setColabDraftPrompt('');
  }, [nav]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeChat, setActiveChat] = useState<{ id: string | null; temporary: boolean }>({ id: null, temporary: false });
  const activeConvId = activeChat.id;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([]);
  const [proposals, setProposals] = useState<ProposalDraft[]>([]);
  const [approvalAudit, setApprovalAudit] = useState<ApprovalAuditRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [finance, setFinance] = useState<{
    entries: FinanceEntry[];
    byCurrency: Record<string, { receiptsCents: number; expensesCents: number; modelCostsCents: number; invoiceDraftsCents: number; profitCents: number }>;
  }>({ entries: [], byCurrency: {} });
  const [knowledge, setKnowledge] = useState<Array<KnowledgeDocument & { injectionFlagged?: boolean }>>([]);
  const [activity, setActivity] = useState<ActivityLogEntry[]>([]);
  const [usageRange, setUsageRange] = useState<'today' | '7d' | '30d' | 'all'>('all');
  const [usageSummary, setUsageSummary] = useState<
    (UsageSummaryReport & { dailyTrend: Array<{ date: string; tokens: number }>; quotas: QuotaSnapshot[] }) | null
  >(null);
  const [colabJobs, setColabJobs] = useState<Array<{ jobId: string; title: string; status: string; runtimePreference: string; createdAt: string; importedAt: string | null }>>([]);
  const [scheduleStatus, setScheduleStatus] = useState<Awaited<ReturnType<NexoraPreloadApi['schedule']['status']>> | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);
  const [securityStatus, setSecurityStatus] = useState<{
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
  } | null>(null);
  const [toast, setToast] = useState('');
  const activeConvIdRef = useRef<string | null>(null);
  const usageRangeRef = useRef<'today' | '7d' | '30d' | 'all'>('all');
  const knowledgeSearchSeqRef = useRef(0);
  const knowledgeQueryRef = useRef('');

  const navigateTo = useCallback((next: NavKey) => {
    setNav((prev) => {
      if (prev === next) return prev;
      setNavHistory((hist) => [...hist.slice(-19), prev]);
      setNavForward([]);
      return next;
    });
  }, []);

  const goBack = useCallback(() => {
    setNavHistory((hist) => {
      if (hist.length === 0) {
        setNav('chat');
        return hist;
      }
      const prev = hist[hist.length - 1];
      setNav((curr) => {
        setNavForward((fwd) => [...fwd.slice(-19), curr]);
        return prev;
      });
      return hist.slice(0, -1);
    });
  }, []);

  const goForward = useCallback(() => {
    setNavForward((fwd) => {
      if (fwd.length === 0) return fwd;
      const next = fwd[fwd.length - 1];
      setNav((curr) => {
        setNavHistory((hist) => [...hist.slice(-19), curr]);
        return next;
      });
      return fwd.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.altKey && ev.key === 'ArrowLeft') {
        ev.preventDefault();
        goBack();
        return;
      }
      if (ev.altKey && ev.key === 'ArrowRight') {
        ev.preventDefault();
        goForward();
        return;
      }
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey) return;
      const map: Record<string, NavKey> = {
        '1': 'chat',
        '2': 'workflow',
        '3': 'approvals',
        '4': 'employees',
        '5': 'usage',
        '6': 'settings',
      };
      if (map[ev.key]) {
        ev.preventDefault();
        navigateTo(map[ev.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goBack, goForward, navigateTo]);

  // Keep the thread ID and mode together, including navigation and deletion.
  const selectChat = useCallback((id: string | null, temporary = false) => {
    activeConvIdRef.current = id;
    setActiveChat({ id, temporary });
    setMessages([]);
  }, []);

  const reloadChat = useCallback(async (workspaceId: string, id: string) => {
    const history = await window.nexora.chat.messages(workspaceId, id);
    if (activeConvIdRef.current === id) setMessages(history);
  }, []);

  useEffect(() => {
    usageRangeRef.current = usageRange;
  }, [usageRange]);

  const loadWorkspaceData = useCallback(
    async (wsId: string, range?: 'today' | '7d' | '30d' | 'all', restoreRecent = false) => {
      const effectiveRange = range ?? usageRangeRef.current;
      const knowSeq = ++knowledgeSearchSeqRef.current;
      const activeKnowQuery = knowledgeQueryRef.current;
      const [convs, emps, wfs, rns, opps, props, appr, prjs, fin, know, act, usg, cjobs, sched, uModels] = await Promise.all([
        window.nexora.chat.list(wsId),
        window.nexora.employees.list(wsId),
        window.nexora.workflows.list(wsId),
        window.nexora.runs.list(wsId),
        window.nexora.sales.list(wsId),
        window.nexora.proposals.list(wsId),
        window.nexora.approvals.audit(wsId),
        window.nexora.projects.list(wsId),
        window.nexora.finance.summary(wsId),
        window.nexora.knowledge.list(wsId, activeKnowQuery),
        window.nexora.activity.list(wsId),
        window.nexora.usage.summary({ workspaceId: wsId, range: effectiveRange }),
        window.nexora.colab.listJobs(wsId),
        window.nexora.schedule.status(wsId),
        window.nexora.models.list(wsId),
      ]);
      setConversations(convs);
      setEmployees(emps);
      setWorkflows(wfs);
      setRuns(rns);
      setOpportunities(opps);
      setProposals(props);
      setApprovalAudit(appr);
      setProjects(prjs);
      setFinance(fin);
      if (knowledgeSearchSeqRef.current === knowSeq) setKnowledge(know);
      setActivity(act);
      setUsageSummary(usg);
      setColabJobs(cjobs);
      setScheduleStatus(sched);
      setUserModels(uModels);

      const nextConv = convs[0]?.id ?? null;
      if (restoreRecent && nextConv && !activeConvIdRef.current) {
        selectChat(nextConv);
        await reloadChat(wsId, nextConv);
      }
    },
    [selectChat, reloadChat],
  );

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [data, sec] = await Promise.all([
        window.nexora.bootstrap(),
        window.nexora.security.status(),
      ]);
      setAppVersion(data.appVersion);
      setUserDataPath(data.userDataPath);
      setOsEncryptionAvailable(data.osEncryptionAvailable);
      setWorkspace(data.activeWorkspace);
      if (data.userModels) setUserModels(data.userModels as UserModelProfile[]);
      if (data.updaterState) setUpdaterState(data.updaterState as UpdaterState);
      setSecurityStatus(sec);
      await loadWorkspaceData(data.activeWorkspace.id, 'all', true);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    void bootstrap();
    const unsubscribe = window.nexora.updater.onState((nextState) => {
      setUpdaterState(nextState as UpdaterState);
    });
    return () => {
      unsubscribe();
    };
  }, [bootstrap]);

  useEffect(() => {
    if (!workspace) return;
    document.documentElement.setAttribute('data-theme', workspace.theme);
    document.documentElement.setAttribute('dir', workspace.language === 'ur' ? 'rtl' : 'ltr');
  }, [workspace?.theme, workspace?.language]);

  if (loadError) {
    return (
      <main className="wizard-wrap" role="alert">
        <h1 className="card-title">Could not load the local workspace</h1>
        <p>Check that the data folder is available and writable, then try again. Keep your database and backups.</p>
        <button className="btn btn-primary" onClick={() => void bootstrap()}>Retry</button>
      </main>
    );
  }

  if (loading || !workspace) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div className="card">Loading Nexora AI Desktop workspace...</div>
      </div>
    );
  }

  const strings = getStrings(workspace.language);

  const handleSaveWorkspace = async (patch: Partial<WorkspaceRecord>) => {
    const updated = await window.nexora.workspace.update(workspace.id, patch);
    setWorkspace(updated);
    await loadWorkspaceData(updated.id);
  };

  const handleRunDubaiDemo = async () => {
    if (workspace.globalPaused) {
      setToast('Emergency pause is active. Resume work before running the offline demo.');
      return;
    }
    let convId = activeChat.temporary ? null : activeConvId;
    let createdNew = false;
    if (!convId) {
      const created = await window.nexora.chat.create(workspace.id, { title: 'Dubai Restaurant Demo (Offline Fixtures)' });
      convId = created.id;
      createdNew = true;
      selectChat(convId);
    }
    try {
      const res = await window.nexora.demo.runDubai(workspace.id, convId);
      await loadWorkspaceData(workspace.id);
      await reloadChat(workspace.id, convId);
      setSelectedRunId(res.run.id);
      setToast(`Offline Demo finished: ${res.postedCount} posted project, ${res.prospectCount} separate prospect, ${res.pendingDraftsCount} pending draft, 0 external messages.`);
    } catch (err) {
      if (createdNew && convId) {
        await window.nexora.chat.delete(workspace.id, convId).catch(() => {});
        selectChat(null);
      }
      setToast(String((err as Error)?.message || 'Could not run offline demo.'));
    }
  };

  if (!workspace.onboardingCompleted) {
    return (
      <OnboardingWizard
        workspace={workspace}
        userModels={userModels}
        onSaveWorkspace={handleSaveWorkspace}
        onSaveModel={async (input) => {
          await window.nexora.models.save(workspace.id, input);
          setUserModels(await window.nexora.models.list(workspace.id));
        }}
        onOpenExternal={(url) => void window.nexora.openExternal(url)}
      />
    );
  }

  const pendingApprovals = proposals.filter(p => p.workspaceId === workspace.id && !p.isDemoFixture && p.status === 'pending_approval').length;

  const navItems: Array<{ key: NavKey; badge?: number }> = [
    { key: 'chat' },
    { key: 'workflow' },
    { key: 'team' },
    { key: 'approvals', badge: pendingApprovals || undefined },
    { key: 'employees', badge: employees.filter((e) => e.active).length || undefined },
    { key: 'usage' },
    { key: 'connections' },
    { key: 'sales', badge: opportunities.filter(o => !o.isDemoFixture && o.kind === 'posted' && o.status === 'open').length || undefined },
    { key: 'projects', badge: projects.filter(project => !project.isDemoFixture).length || undefined },
    { key: 'finance' },
    { key: 'knowledge' },
    { key: 'activity' },
    { key: 'settings' },
  ];

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`} dir={strings.dir}>
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark">
            <span className="brand-badge">N</span>
            {!sidebarCollapsed && <span>{strings.appTitle}</span>}
          </div>
          <button className="btn btn-sm panel-toggle" onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!sidebarCollapsed}>
            <WorkspaceIcon name="panel" />
          </button>
        </div>

        <nav className="nav-list" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-btn ${nav === item.key ? 'active' : ''}`}
              onClick={() => navigateTo(item.key)}
              title={strings.nav[item.key]}
              aria-label={strings.nav[item.key]}
              aria-current={nav === item.key ? 'page' : undefined}
            >
              <WorkspaceIcon name={item.key} />
              {!sidebarCollapsed && <span>{strings.nav[item.key]}</span>}
              {!sidebarCollapsed && item.badge != null && <span className="nav-count">{item.badge}</span>}
            </button>
          ))}
        </nav>

        {!sidebarCollapsed && (
          <div className="workspace-caption">
            <strong title={workspace.companyName}>{workspace.companyName}</strong>
            {workspace.companyIndustry && <span>{workspace.companyIndustry}</span>}
            <span>{workspace.timezone} · v{appVersion}</span>
          </div>
        )}
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-group">
            {(navHistory.length > 0 || nav !== 'chat') && (
              <button
                className="btn btn-sm"
                style={{ padding: '4px 9px' }}
                onClick={goBack}
                title="Go Back (Alt+Left)"
              >
                ← Back
              </button>
            )}
            {navForward.length > 0 && (
              <button
                className="btn btn-sm"
                style={{ padding: '4px 8px' }}
                onClick={goForward}
                title="Go Forward (Alt+Right)"
              >
                →
              </button>
            )}
            <strong>{strings.nav[nav]}</strong>
            <span className="pill pill-ok">{strings.noAutoSendBadge}</span>
            {workspace.globalPaused && <span className="pill pill-danger">PAUSED</span>}
          </div>
          <div className="topbar-group">
            <button
              className="btn btn-sm"
              onClick={async () => {
                const st = (await window.nexora.updater.check()) as UpdaterState;
                setUpdaterState(st);
                setToast(st.message);
              }}
            >
              {updaterState?.status === 'checking'
                ? 'Checking...'
                : updaterState?.updateAvailable
                  ? `Update v${updaterState.latestVersion}`
                  : '↻ Updates'}
            </button>
            <button
              className={`btn btn-sm ${workspace.globalPaused ? 'btn-primary' : 'btn-danger'}`}
              onClick={() => void handleSaveWorkspace({ globalPaused: !workspace.globalPaused })}
            >
              {workspace.globalPaused ? strings.resumeWork : strings.emergencyPause}
            </button>
            <button
              className="btn btn-sm"
              onClick={() => void handleSaveWorkspace({ theme: workspace.theme === 'dark' ? 'light' : 'dark' })}
            >
              {workspace.theme === 'dark' ? '☀ Light' : '☾ Pure Black'}
            </button>
          </div>
        </header>

        <main className={nav === 'chat' ? 'content-scroll chat-content' : 'content-scroll'}>
          {(!isValidTimeZone(workspace.timezone) || !isValidTimeZone(workspace.scheduleTimezone)) && (
            <p className="banner" role="alert">
              A saved time zone is invalid. Nexora will use UTC for that setting until you save a valid time zone in Settings.
            </p>
          )}
          {updaterState && (updaterState.status === 'available' || updaterState.status === 'downloading' || updaterState.status === 'ready_to_install') && (
            <div className="banner banner-update">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="pill pill-info">AUTO-UPDATE</span>
                <span>{updaterState.message}</span>
                {updaterState.status === 'downloading' && (
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${updaterState.progressPercent}%` }} />
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {updaterState.status === 'available' && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      const st = (await window.nexora.updater.download()) as UpdaterState;
                      setUpdaterState(st);
                    }}
                  >
                    Download Verified Update
                  </button>
                )}
                {updaterState.status === 'ready_to_install' && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      const res = (await window.nexora.updater.install()) as { launched: boolean; message: string; installCommand: string | null };
                      setToast(res.installCommand ? `${res.message} · ${res.installCommand}` : res.message);
                    }}
                  >
                    {updaterState.installCommand ? 'Reveal Linux Package' : 'Install & Restart'}
                  </button>
                )}
                {updaterState.releaseNotesUrl && (
                  <button
                    className="btn btn-sm"
                    onClick={() => void window.nexora.openExternal(updaterState.releaseNotesUrl!)}
                  >
                    Release Notes
                  </button>
                )}
              </div>
            </div>
          )}

          {toast && (
            <div className="banner banner-ok">
              <span>{toast}</span>
              <button className="btn btn-sm" onClick={() => setToast('')}>Dismiss</button>
            </div>
          )}

          <React.Activity mode={nav === 'chat' ? 'visible' : 'hidden'}>
            <ChatView
              key={workspace.id}
              workspace={workspace}
              conversations={conversations}
              employees={employees}
              activeConvId={activeConvId}
              temporaryMode={activeChat.temporary}
              messages={messages}
              runs={runs}
              pendingProposals={pendingApprovals}
              userModels={userModels}
              onSelectConv={async (id) => {
                selectChat(id);
                await reloadChat(workspace.id, id);
              }}
              onCreateConv={async (temporary) => {
                // Do not fill history with empty threads before the first message.
                selectChat(null, temporary);
              }}
              onPinConv={async (id) => {
                await window.nexora.chat.pin(workspace.id, id);
                setConversations(await window.nexora.chat.list(workspace.id));
              }}
              onDeleteConv={async (id) => {
                await window.nexora.chat.delete(workspace.id, id);
                const nextConvs = await window.nexora.chat.list(workspace.id);
                setConversations(nextConvs);
                if (activeConvIdRef.current === id) {
                  const fallback = nextConvs[0]?.id ?? null;
                  selectChat(fallback);
                  if (fallback) await reloadChat(workspace.id, fallback);
                }
              }}
              onSend={async (content, connector, model, userModelId, attachments, agentId, onCreated) => {
                if (workspace.globalPaused) throw new Error('Emergency pause is active. Resume work to send this draft.');
                const temporary = activeChat.temporary;
                let convId = activeConvId;
                if (!convId) {
                  const created = await window.nexora.chat.create(workspace.id, { firstMessage: content, temporary, connector, model });
                  convId = created.id;
                  onCreated?.(created.id);
                  if (activeConvIdRef.current === null) selectChat(convId, temporary);
                }
                const res = await window.nexora.chat.send({
                  workspaceId: workspace.id,
                  conversationId: convId,
                  temporary,
                  content,
                  connector,
                  model,
                  userModelId: userModelId ?? null,
                  attachments: attachments ?? [],
                  agentId,
                });
                if (temporary) {
                  if (activeConvIdRef.current === convId) {
                    setMessages((prev) => [...prev, res.ownerMessage, res.assistantMessage]);
                  }
                } else {
                  await reloadChat(workspace.id, convId);
                  await loadWorkspaceData(workspace.id);
                }
              }}
              onPickAttachment={() => window.nexora.chat.pickAttachment()}
              onExportChat={async () => {
                if (!activeConvId || activeChat.temporary) return;
                const res = (await window.nexora.chat.exportMd(workspace.id, activeConvId)) as { savedPath: string | null };
                if (res.savedPath) setToast(`Exported chat to ${res.savedPath}`);
              }}
              onNavigate={(target) => {
                if (target === 'colab') {
                  setConnectionsInitialTab('colab');
                  navigateTo('connections');
                  return;
                }
                if (target === 'connections') {
                  setConnectionsInitialTab('models');
                }
                navigateTo(target);
              }}
              onSendToColab={(promptText) => {
                setColabDraftPrompt(promptText);
                setConnectionsInitialTab('colab');
                navigateTo('connections');
              }}
              onOpenWorkflowRun={(runId) => {
                setSelectedRunId(runId);
                navigateTo('workflow');
              }}
              onOpenExternal={(url) => void window.nexora.openExternal(url)}
            />
          </React.Activity>

          {nav === 'team' && <DesktopTeam workspace={workspace.id} />}
          {nav === 'workflow' && (
            <WorkflowView
              workspace={workspace}
              runs={runs}
              workflows={workflows}
              employees={employees}
              userModels={userModels}
              selectedRunId={selectedRunId}
              onSelectRun={setSelectedRunId}
              onRunWorkflow={async (workflowId, inputPrompt, userModelId) => {
                const run = (await window.nexora.workflows.run(workspace.id, workflowId, {
                  inputPrompt,
                  userModelId: userModelId || null,
                  ...(!userModelId ? { connector: 'offline_fixture' as const, model: 'offline-template' } : {}),
                })) as RunRecord;
                await loadWorkspaceData(workspace.id);
                setSelectedRunId(run.id);
                setToast(run.summary);
                return run;
              }}
              onResumeRun={async (runId, approvalNote, userModelId) => {
                const run = (await window.nexora.runs.resume(workspace.id, runId, approvalNote, userModelId)) as RunRecord;
                await loadWorkspaceData(workspace.id);
                setSelectedRunId(run.id);
                setToast(run.summary);
                return run;
              }}
              onExportRun={async (runId) => {
                const res = (await window.nexora.runs.exportMd(workspace.id, runId)) as { savedPath: string | null };
                if (res.savedPath) setToast(`Exported workflow report to ${res.savedPath}`);
              }}
              onCancelRun={async (id) => {
                const res = await window.nexora.runs.cancel(workspace.id, id);
                setToast(res.note);
                await loadWorkspaceData(workspace.id);
              }}
              onSaveWorkflow={async (wf) => {
                await window.nexora.workflows.save(workspace.id, wf);
                await loadWorkspaceData(workspace.id);
              }}
              onRunDubaiDemo={handleRunDubaiDemo}
            />
          )}

          {nav === 'approvals' && (
            <ApprovalsView
              proposals={proposals}
              opportunities={opportunities}
              audit={approvalAudit}
              initialSelectedId={selectedProposalId}
              onEditProposal={async (id, patch) => {
                await window.nexora.proposals.edit(workspace.id, id, patch);
                await loadWorkspaceData(workspace.id);
              }}
              onDecide={async (id, ver, decision, note) => {
                await window.nexora.proposals.decide(workspace.id, id, ver, decision, note);
                await loadWorkspaceData(workspace.id);
              }}
              onCopyApproved={async (id) => {
                await window.nexora.proposals.copyApproved(workspace.id, id);
              }}
              onExportApproved={async (id) => {
                const res = (await window.nexora.proposals.exportMd(workspace.id, id)) as { savedPath: string | null };
                if (res.savedPath) {
                  await loadWorkspaceData(workspace.id);
                  setToast(`Exported approved proposal to ${res.savedPath}`);
                }
                return res.savedPath;
              }}
            />
          )}

          {nav === 'employees' && (
            <EmployeesView
              employees={employees}
              onCreate={async (input) => {
                const created = await window.nexora.employees.create(workspace.id, input);
                await loadWorkspaceData(workspace.id);
                return created;
              }}
              onCreateFromText={async (prompt) => {
                const created = await window.nexora.employees.createFromText(workspace.id, prompt);
                await loadWorkspaceData(workspace.id);
                return created;
              }}
              onUpdate={async (id, patch, note) => {
                await window.nexora.employees.update(workspace.id, id, patch, note);
                await loadWorkspaceData(workspace.id);
              }}
              onDuplicate={async (id) => {
                await window.nexora.employees.duplicate(workspace.id, id);
                await loadWorkspaceData(workspace.id);
              }}
              onRevoke={async (id) => {
                await window.nexora.employees.revoke(workspace.id, id);
                await loadWorkspaceData(workspace.id);
              }}
              onRollback={async (id, ver) => {
                await window.nexora.employees.rollback(workspace.id, id, ver);
                await loadWorkspaceData(workspace.id);
              }}
            />
          )}

          {nav === 'usage' && (
            <UsageView
              workspace={workspace}
              summary={usageSummary}
              range={usageRange}
              onChangeRange={async (r) => {
                setUsageRange(r);
                setUsageSummary(await window.nexora.usage.summary({ workspaceId: workspace.id, range: r }));
              }}
              onLoadFixture={() => window.nexora.usage.loadFixture()}
              onImportT3Json={async (raw) => {
                const result = await window.nexora.usage.importT3Json(workspace.id, raw);
                await loadWorkspaceData(workspace.id, usageRange);
                return result;
              }}
              onExportCsv={() => window.nexora.usage.exportCsv({ workspaceId: workspace.id, range: usageRange })}
            />
          )}

          {nav === 'connections' && (
            <ConnectionsView
              workspace={workspace}
              userModels={userModels}
              colabJobs={colabJobs}
              osEncryptionAvailable={osEncryptionAvailable}
              initialTab={connectionsInitialTab}
              initialColabObjective={colabDraftPrompt}
              onRefresh={async () => {
                setUserModels(await window.nexora.models.list(workspace.id));
              }}
              onSaveModel={async (input) => {
                await window.nexora.models.save(workspace.id, input);
                setUserModels(await window.nexora.models.list(workspace.id));
              }}
              onToggleModel={async (id, enabled) => {
                await window.nexora.models.toggle(workspace.id, id, enabled);
                setUserModels(await window.nexora.models.list(workspace.id));
              }}
              onRemoveModel={async (id) => {
                const result = await window.nexora.models.remove(workspace.id, id);
                if (!result.removed) throw new Error('Model profile was not found.');
                await loadWorkspaceData(workspace.id);
              }}
              onTestModel={async (id) => {
                return (await window.nexora.models.test(workspace.id, id)) as ConnectionChecks;
              }}
              onDiscoverOllama={async (baseUrl) => {
                return (await window.nexora.models.discoverOllama(workspace.id, baseUrl)) as ConnectionChecks;
              }}
              onUpdateWorkspace={handleSaveWorkspace}
              onExportColabJob={async (title, objective, runtime) => {
                const res = await window.nexora.colab.exportJob(workspace.id, {
                  title,
                  objective,
                  runtimePreference: runtime,
                  approvedFields: {},
                });
                await loadWorkspaceData(workspace.id);
                return res.savedPath
                  ? `Exported Colab job ${res.jobId} to ${res.savedPath}`
                  : 'Export cancelled.';
              }}
              onImportColabResult={async (rawJson) => {
                const res = await window.nexora.colab.importResultJson(workspace.id, rawJson);
                await loadWorkspaceData(workspace.id);
                return res;
              }}
              onOpenExternal={(url) => void window.nexora.openExternal(url)}
            />
          )}

          {nav === 'sales' && (
            <SalesView
              opportunities={opportunities}
              onCreateOpportunity={async (input) => {
                await window.nexora.sales.create(workspace.id, input);
                await loadWorkspaceData(workspace.id);
                setToast('Saved opportunity to your local pipeline.');
              }}
              onUpdateStatus={async (oppId, status) => {
                await window.nexora.sales.updateStatus(workspace.id, oppId, status);
                await loadWorkspaceData(workspace.id);
              }}
              onDraftProposal={async (oppId) => {
                const res = (await window.nexora.sales.draftProposal(workspace.id, oppId)) as { draft?: { id?: string } };
                await loadWorkspaceData(workspace.id);
                if (res?.draft?.id) setSelectedProposalId(res.draft.id);
                setToast('Proposal draft ready for owner review in Approvals.');
                navigateTo('approvals');
              }}
              onConfirmWin={async (oppId) => {
                await window.nexora.projects.confirmWin(workspace.id, oppId);
                await loadWorkspaceData(workspace.id);
                setToast(opportunities.find(o => o.id === oppId)?.isDemoFixture ? 'Created a demo project.' : 'Created the linked project.');
              }}
              onExportCrm={() => window.nexora.sales.exportCrm(workspace.id)}
              onOpenExternal={(url) => void window.nexora.openExternal(url)}
            />
          )}

          {nav === 'projects' && (
            <ProjectsView
              projects={projects}
              onUpdateProject={async (projectId, patch) => {
                await window.nexora.projects.update(workspace.id, projectId, patch);
                await loadWorkspaceData(workspace.id);
              }}
              onCreateDraftInvoice={async (projectId, amountCents, currency, reference, note) => {
                await window.nexora.finance.add(workspace.id, {
                  projectId,
                  kind: 'invoice_draft',
                  amountCents,
                  currency,
                  reference,
                  note,
                });
                await loadWorkspaceData(workspace.id);
              }}
              onExportProject={async (projectId) => {
                const res = (await window.nexora.projects.exportMd(workspace.id, projectId)) as { savedPath: string | null };
                if (res.savedPath) {
                  await loadWorkspaceData(workspace.id);
                  setToast(`Exported project brief to ${res.savedPath}`);
                }
                return res.savedPath;
              }}
            />
          )}

          {nav === 'finance' && (
            <FinanceView
              finance={finance}
              onAddEntry={async (entry) => {
                await window.nexora.finance.add(workspace.id, entry);
                await loadWorkspaceData(workspace.id);
              }}
            />
          )}

          {nav === 'knowledge' && (
            <KnowledgeView
              docs={knowledge}
              onSearch={async (q) => {
                knowledgeQueryRef.current = q;
                const seq = ++knowledgeSearchSeqRef.current;
                const result = await window.nexora.knowledge.list(workspace.id, q);
                if (knowledgeSearchSeqRef.current === seq) setKnowledge(result);
              }}
              onAdd={async (doc) => {
                await window.nexora.knowledge.add(workspace.id, doc);
                await loadWorkspaceData(workspace.id);
              }}
              onUpdate={async (id, patch) => {
                await window.nexora.knowledge.update(workspace.id, id, patch);
                await loadWorkspaceData(workspace.id);
              }}
              onRevoke={async (id) => {
                await window.nexora.knowledge.revoke(workspace.id, id);
                await loadWorkspaceData(workspace.id);
              }}
              onDelete={async (id) => {
                await window.nexora.knowledge.delete(workspace.id, id);
                await loadWorkspaceData(workspace.id);
              }}
            />
          )}

          {(nav === 'activity' || nav === 'settings') && (
            <ActivitySettingsView
              mode={nav}
              workspace={workspace}
              activity={activity}
              scheduleStatus={scheduleStatus}
              userDataPath={userDataPath}
              appVersion={appVersion}
              updaterState={updaterState}
              securityStatus={securityStatus}
              onCheckUpdates={async () => {
                const st = (await window.nexora.updater.check()) as UpdaterState;
                setUpdaterState(st);
                setToast(st.message);
              }}
              onDownloadUpdate={async () => {
                const st = (await window.nexora.updater.download()) as UpdaterState;
                setUpdaterState(st);
                setToast(st.message);
              }}
              onInstallUpdate={async () => {
                const res = (await window.nexora.updater.install()) as { launched: boolean; message: string; installCommand: string | null };
                setToast(res.installCommand ? `${res.message} · ${res.installCommand}` : res.message);
              }}
              onOpenExternal={(url) => void window.nexora.openExternal(url)}
              onUpdateWorkspace={handleSaveWorkspace}
              onBackup={async () => {
                const res = await window.nexora.workspace.backup(workspace.id);
                if (res) setToast(`Created verified backup at ${res.path} (${res.sizeBytes} bytes).`);
              }}
              onGenerateReport={async () => {
                return (await window.nexora.reports.generate(workspace.id)) as { generatedAt: string; markdown: string };
              }}
              onExportReport={async () => {
                const res = (await window.nexora.reports.exportMd(workspace.id)) as { savedPath: string | null };
                if (res.savedPath) {
                  await loadWorkspaceData(workspace.id);
                  setToast(`Exported Executive Report to ${res.savedPath}`);
                }
                return res.savedPath;
              }}
              onDeleteWorkspaceData={async () => {
                await window.nexora.workspace.deleteData(workspace.id);
                selectChat(null);
                setSelectedRunId(null);
                setColabDraftPrompt('');
                setUsageRange('all');
                setNav('chat');
                setNavHistory([]);
                setNavForward([]);
                await bootstrap();
                setToast('Local workspace data wiped cleanly.');
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};
