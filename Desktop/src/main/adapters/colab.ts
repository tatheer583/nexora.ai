/** Job JSON exchange and injected MCP tests. Live transport is on HOLD. */
import { randomUUID } from 'node:crypto';
import type { ColabEnvironmentStatus, ColabJobPackage, ColabResultPackage, MeterReadingInput } from '../../shared/types';
import type { DesktopDatabase } from '../db';
import type { UsageService } from '../services/usage';
import { defaultCliExec, type CliExecFn } from './cli-agents';

import { COLAB_SOURCE, COLAB_COMMAND, COLAB_PIN as OFFICIAL_COLAB_MCP_REPO } from '../../shared/colabPin';
export { OFFICIAL_COLAB_MCP_REPO };

export const COLAB_MCP_CONFIG_SNIPPET = JSON.stringify(
  {
    mcpServers: {
      'colab-mcp': {
        command: 'uvx',
        args: [OFFICIAL_COLAB_MCP_REPO],
        timeout: 30000,
      },
    },
  },
  null,
  2,
);

export interface ColabMcpClientTransport {
  listTools(): Promise<Array<{ name: string; description?: string }>>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
  onToolsListChanged?(cb: () => void): void;
  close?(): void;
}

export function resolveSafeColabMcpCommand(customCommand?: string): { command: string; args: string[] } {
  const raw = (customCommand || '').trim();
  // Upgrade old presets at launch without overwriting user preferences.
  if (!raw || raw === COLAB_COMMAND || raw === 'uvx ' + COLAB_SOURCE || raw === 'colab-mcp') {
    return { command: 'uvx', args: [OFFICIAL_COLAB_MCP_REPO] };
  }
  throw new Error('Choose the pinned Colab preset or use job JSON.');
}

const hasText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringList = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');
const validTimestamp = (value: unknown) =>
  hasText(value) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) &&
  Number.isFinite(Date.parse(value));

// Validate untrusted JSON before binding any IDs to SQLite, recording usage
// or marking an exported job as consumed.
function validateResult(data: ColabResultPackage): string | null {
  if (!data || data.schemaVersion !== 1 ||
      ![data.workspaceId, data.jobId, data.stepId, data.attemptId].every(hasText)) {
    return 'Expected schemaVersion 1 and the workspace, job, step and attempt IDs from the export.';
  }
  if (!data.result || typeof data.result !== 'object' || Array.isArray(data.result) ||
      !stringList(data.sourceReferences) || !stringList(data.errors) ||
      (data.model !== null && !hasText(data.model)) ||
      (data.tokenizerVersion != null && !hasText(data.tokenizerVersion))) {
    return 'Provide a result object, sourceReferences and errors arrays, and a model name or null.';
  }
  if (!hasText(data.runtime) || (data.accelerator != null && !hasText(data.accelerator)) ||
      !Number.isFinite(data.runtimeMinutes) || data.runtimeMinutes < 0 ||
      !validTimestamp(data.startedAt) || !validTimestamp(data.finishedAt) ||
      Date.parse(data.finishedAt) < Date.parse(data.startedAt)) {
    return 'Check runtime, non-negative minutes and start/end timestamps including their time zone.';
  }
  const { promptTokens, generatedTokens, tokenBasis } = data;
  if (tokenBasis !== undefined && tokenBasis !== 'locally_measured' && tokenBasis !== 'unavailable') {
    return 'Unknown token basis. Use locally_measured or unavailable.';
  }
  if (promptTokens != null || generatedTokens != null || tokenBasis === 'locally_measured') {
    if (!data.model || promptTokens == null || generatedTokens == null ||
        !Number.isSafeInteger(promptTokens) || promptTokens < 0 ||
        !Number.isSafeInteger(generatedTokens) || generatedTokens < 0 ||
        !Number.isSafeInteger(promptTokens + generatedTokens)) {
      return 'Provide the model and two non-negative whole token counts or omit unmeasured counts.';
    }
  }
  return null;
}

export class ColabIntegrationService {
  private readonly db: DesktopDatabase;
  private readonly usage: UsageService;
  private readonly execFn: CliExecFn;
  private mcpTransport: ColabMcpClientTransport | null;
  private discoveredTools: Array<{ name: string; description?: string }> = [];
  private activeNotebook: { title: string; runtime: string; accelerator: string | null; connectedAt: string } | null =
    null;
  private lastError: string | null = null;
  private activeCommand = 'uvx';
  private activeArgs: string[] = [OFFICIAL_COLAB_MCP_REPO];

  constructor(
    db: DesktopDatabase,
    usage: UsageService,
    mcpTransport: ColabMcpClientTransport | null = null,
    execFn: CliExecFn = defaultCliExec,
  ) {
    this.db = db;
    this.usage = usage;
    this.execFn = execFn;
    this.mcpTransport = mcpTransport;
    if (mcpTransport?.onToolsListChanged) {
      mcpTransport.onToolsListChanged(() => {
        void this.refreshTools();
      });
    }
  }

  public setMcpTransport(transport: ColabMcpClientTransport | null): void {
    if (this.mcpTransport && this.mcpTransport !== transport) {
      this.mcpTransport.close?.();
    }
    this.mcpTransport = transport;
    if (transport?.onToolsListChanged) {
      transport.onToolsListChanged(() => {
        void this.refreshTools();
      });
    }
  }

  public async detectEnvironment(workspaceId: string): Promise<ColabEnvironmentStatus> {
    const ws = this.db.getWorkspace(workspaceId);
    const [uvxRes, pyRes, py3Res, gitRes] = await Promise.all([
      this.execFn('uvx', ['--version'], { timeoutMs: 3500 }),
      this.execFn('python', ['--version'], { timeoutMs: 3500 }),
      this.execFn('python3', ['--version'], { timeoutMs: 3500 }),
      this.execFn('git', ['--version'], { timeoutMs: 3500 }),
    ]);
    const pythonCheck = pyRes.ok ? pyRes : py3Res;
    return {
      mcpConnected: Boolean(this.mcpTransport && this.discoveredTools.length > 0),
      mcpCommand: this.activeCommand,
      mcpArgs: this.activeArgs,
      discoveredTools: this.discoveredTools,
      activeNotebook: this.activeNotebook,
      manualFallbackReady: true,
      prerequisites: {
        uvx: { ok: uvxRes.ok, version: uvxRes.ok ? uvxRes.stdout.split(/\r?\n/)[0] : undefined, path: uvxRes.path },
        python: {
          ok: pythonCheck.ok,
          version: pythonCheck.ok ? (pythonCheck.stdout || pythonCheck.stderr).split(/\r?\n/)[0] : undefined,
          path: pythonCheck.path,
        },
        git: { ok: gitRes.ok, version: gitRes.ok ? gitRes.stdout.split(/\r?\n/)[0] : undefined, path: gitRes.path },
        colabMcpBinary: { ok: Boolean(this.mcpTransport) },
      },
      accountEmail: ws?.colabAccountEmail || '',
      defaultRuntime: ws?.colabDefaultRuntime || 'cpu',
      mcpConfigSnippet: COLAB_MCP_CONFIG_SNIPPET,
      lastError: this.lastError ?? (this.mcpTransport ? null : 'Live Colab MCP is on HOLD. Local job JSON exchange is available.'),
    };
  }

  public async connectLiveMcp(
    workspaceId: string,
    customCommand?: string,
    transportFactory?: (cmd: string, args: string[]) => Promise<ColabMcpClientTransport>,
  ): Promise<ColabEnvironmentStatus> {
    this.lastError = null;
    try {
      const ws = this.db.getWorkspace(workspaceId);
      const spec = resolveSafeColabMcpCommand(customCommand ?? ws?.colabMcpCommand);
      this.activeCommand = spec.command;
      this.activeArgs = spec.args;

      if (!transportFactory) throw new Error('Live Colab MCP is on HOLD. Use job JSON exchange.');
      this.setMcpTransport(await transportFactory(spec.command, spec.args));
      await this.refreshTools();
      this.db.logActivity(
        workspaceId,
        'colab',
        'info',
        'Connected Google Colab MCP bridge',
        `${spec.command} ${spec.args.join(' ')} (${this.discoveredTools.length} tool(s) discovered)`,
      );
    } catch (err) {
      this.lastError = String((err as Error).message || err);
      this.disconnect();
      this.db.logActivity(workspaceId, 'colab', 'warn', 'Colab MCP connect failed', this.lastError);
    }
    return this.detectEnvironment(workspaceId);
  }

  public async callMcpTool(workspaceId: string, toolName: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (!this.mcpTransport) {
      throw new Error('Live Colab MCP is on HOLD. Use job JSON exchange.');
    }
    const result = await this.mcpTransport.callTool(toolName, args);
    this.db.logActivity(workspaceId, 'colab', 'info', `Called Colab MCP tool: ${toolName}`, 'User-approved heavy-task execution');
    return result;
  }

  public async refreshTools(): Promise<Array<{ name: string; description?: string }>> {
    if (!this.mcpTransport) {
      this.discoveredTools = [];
      return [];
    }
    this.discoveredTools = await this.mcpTransport.listTools();
    return this.discoveredTools;
  }

  public getStatus(): {
    mcpConnected: boolean;
    discoveredTools: Array<{ name: string; description?: string }>;
    activeNotebook: { title: string; runtime: string; accelerator: string | null; connectedAt: string } | null;
    manualFallbackReady: true;
  } {
    return {
      mcpConnected: Boolean(this.mcpTransport && this.discoveredTools.length > 0),
      discoveredTools: this.discoveredTools,
      activeNotebook: this.activeNotebook,
      manualFallbackReady: true,
    };
  }

  public markNotebookConnected(title: string, runtime: string, accelerator: string | null): void {
    this.activeNotebook = {
      title,
      runtime,
      accelerator,
      connectedAt: new Date().toISOString(),
    };
  }

  public disconnect(): void {
    this.mcpTransport?.close?.();
    this.mcpTransport = null;
    this.activeNotebook = null;
    this.discoveredTools = [];
  }

  /** Prepare a data-only job. Record it only after the file is saved. */
  public createManualJobPackage(input: {
    workspaceId: string;
    stepId?: string;
    title: string;
    objective: string;
    runtimePreference?: 'cpu' | 't4' | 'l4';
    approvedFields: Record<string, unknown>;
  }): { job: ColabJobPackage; jobJson: string } {
    if (!hasText(input.title) || !hasText(input.objective) || !hasText(input.workspaceId) ||
        (input.stepId !== undefined && !hasText(input.stepId)) ||
        (input.runtimePreference !== undefined && !['cpu','t4','l4'].includes(input.runtimePreference))) {
      throw new Error('Invalid job description or runtime.');
    }
    const job: ColabJobPackage = {
      schemaVersion: 1,
      workspaceId: input.workspaceId,
      jobId: `cjob_${randomUUID().slice(0, 12)}`,
      stepId: input.stepId || `step_${randomUUID().slice(0, 8)}`,
      attemptId: `att_1_${randomUUID().slice(0, 6)}`,
      title: input.title,
      objective: input.objective,
      runtimePreference: input.runtimePreference ?? 'cpu',
      approvedFields: selectJobFields(input.approvedFields),
      createdAt: new Date().toISOString(),
    };

    const jobJson = JSON.stringify(job, null, 2);
    return { job, jobJson };
  }

  public recordExport(job: ColabJobPackage): void {
    const jobJson = JSON.stringify(job);
    this.db.conn
      .prepare(
        `INSERT INTO colab_jobs(
          job_id, workspace_id, step_id, attempt_id, title, objective, runtime_preference, status, package_json, created_at
        ) VALUES(?,?,?,?,?,?,?, 'exported', ?, ?)`,
      )
      .run(
        job.jobId,
        job.workspaceId,
        job.stepId,
        job.attemptId,
        job.title,
        job.objective,
        job.runtimePreference,
        jobJson,
        job.createdAt,
      );

    this.db.logActivity(job.workspaceId, 'colab', 'info', `Exported Colab job ${job.jobId}`, `${job.title} (${job.runtimePreference.toUpperCase()})`);
  }

  /**
   * Strictly validate and import a Colab result JSON.
   * Rejects: invalid schema, wrong workspace, unknown/mismatched job/step/attempt, duplicate/already-imported result.
   * Strips any forged `approved` flag; stages for owner review; separates runtime minutes from locally measured tokens.
   */
  public importJobResult(
    expectedWorkspaceId: string,
    rawJson: string,
  ): {
    accepted: boolean;
    reason: string;
    jobId?: string;
    stagedForReview?: boolean;
    runtimeMinutes?: number;
    measuredTokens?: number | null;
  } {
    let parsed: ColabResultPackage;
    try {
      parsed = JSON.parse(rawJson) as ColabResultPackage;
    } catch {
      return { accepted: false, reason: 'Invalid JSON file.' };
    }

    const error = validateResult(parsed);
    if (error) return { accepted: false, reason: error };

    if (parsed.workspaceId !== expectedWorkspaceId) {
      this.db.logActivity(expectedWorkspaceId, 'security', 'warn', 'Rejected wrong-workspace Colab import', `Expected ${expectedWorkspaceId}, got ${parsed.workspaceId}`);
      return { accepted: false, reason: `Workspace mismatch: result belongs to ${parsed.workspaceId}, not active workspace ${expectedWorkspaceId}.` };
    }

    const row = this.db.conn
      .prepare('SELECT * FROM colab_jobs WHERE job_id = ? AND workspace_id = ?')
      .get(parsed.jobId, expectedWorkspaceId);

    if (!row) {
      return { accepted: false, reason: `Unknown jobId (${parsed.jobId}) for this workspace.` };
    }
    if (String(row.step_id) !== parsed.stepId || String(row.attempt_id) !== parsed.attemptId) {
      return { accepted: false, reason: `Stale or mismatched step/attempt for job ${parsed.jobId}.` };
    }
    if (String(row.status) === 'imported') {
      return { accepted: false, reason: `Duplicate import rejected: job ${parsed.jobId} was already imported.` };
    }

    // Security rule: an imported approval flag is NEVER valid — strip it unconditionally.
    const sanitizedResult: ColabResultPackage = {
      ...parsed,
      approved: undefined,
    };
    delete sanitizedResult.approved;

    const now = new Date().toISOString();
    const runtimeMinutes = parsed.runtimeMinutes;
    const measuredTokens =
      parsed.tokenBasis === 'locally_measured' && parsed.promptTokens != null && parsed.generatedTokens != null
        ? parsed.promptTokens + parsed.generatedTokens
        : null;

    let duplicateRejected = false;
    this.db.transaction(() => {
      // Conditionally claim the matching exported attempt inside BEGIN IMMEDIATE so concurrent imports never overwrite (M4).
      const claimed = this.db.conn
        .prepare(
          `UPDATE colab_jobs SET status = 'imported', result_json = ?, imported_at = ?
           WHERE job_id = ? AND workspace_id = ? AND step_id = ? AND attempt_id = ? AND status <> 'imported'`,
        )
        .run(JSON.stringify(sanitizedResult), now, parsed.jobId, expectedWorkspaceId, parsed.stepId, parsed.attemptId);
      if (Number(claimed.changes) !== 1) {
        duplicateRejected = true;
        return;
      }

      // 1. Record Colab hardware runtime minutes strictly in `colab_runtime` scope (NEVER counted as tokens)
      const runtimeEvent: MeterReadingInput = {
        id: `colab-rt-${parsed.jobId}-${parsed.attemptId}`,
        workspaceId: expectedWorkspaceId,
        source: 'Colab',
        scope: 'colab_runtime',
        runId: parsed.jobId,
        stepId: parsed.stepId,
        connector: 'colab',
        provider: 'Google Colab',
        executionHost: `Google Colab (${parsed.accelerator || parsed.runtime || 'CPU'})`,
        kind: 'runtime',
        usageBasis: 'locally_measured',
        runtimeMinutes,
        accelerator: parsed.accelerator || 'CPU',
        timestamp: parsed.finishedAt || now,
      };
      this.usage.recordReading(runtimeEvent);

      // 2. If an open-weight model ran inside the Colab VM and locally measured token IDs, record tokens separately!
      if (measuredTokens !== null && parsed.model) {
        const tokenEvent: MeterReadingInput = {
          id: `colab-tok-${parsed.jobId}-${parsed.attemptId}`,
          workspaceId: expectedWorkspaceId,
          source: 'Nexora',
          scope: 'nexora_run',
          requestId: `colab-req-${parsed.jobId}-${parsed.attemptId}`,
          runId: parsed.jobId,
          stepId: parsed.stepId,
          connector: 'colab',
          provider: 'Google Colab Open-Weight VM',
          requestedModel: parsed.model,
          actualModel: parsed.model,
          executionHost: `Google Colab VM (${parsed.accelerator || 'GPU'})`,
          kind: 'final',
          usageBasis: 'locally_measured',
          inputTokens: parsed.promptTokens,
          outputTokens: parsed.generatedTokens,
          totalTokens: measuredTokens,
          chargeType: 'unknown',
          timestamp: parsed.finishedAt || now,
        };
        this.usage.recordReading(tokenEvent);
      }
    });

    if (duplicateRejected) {
      return { accepted: false, reason: `Duplicate import rejected: job ${parsed.jobId} was already imported.` };
    }

    this.db.logActivity(
      expectedWorkspaceId,
      'colab',
      'info',
      `Imported Colab job ${parsed.jobId} (staged for owner review)`,
      `Runtime: ${runtimeMinutes} min (${parsed.accelerator || 'CPU'}) · Locally measured tokens: ${measuredTokens ?? 'none'} · Imported approval flags stripped.`,
    );

    return {
      accepted: true,
      reason: 'Result validated, staged for owner review, and metered (GPU/CPU minutes kept separate from tokens).',
      jobId: parsed.jobId,
      stagedForReview: true,
      runtimeMinutes,
      measuredTokens,
    };
  }

  public listJobs(workspaceId: string): Array<{
    jobId: string;
    stepId: string;
    attemptId: string;
    title: string;
    objective: string;
    runtimePreference: string;
    status: string;
    importedAt: string | null;
    createdAt: string;
    result: ColabResultPackage | null;
  }> {
    return this.db.conn
      .prepare('SELECT * FROM colab_jobs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(workspaceId)
      .map((r) => ({
        jobId: String(r.job_id),
        stepId: String(r.step_id),
        attemptId: String(r.attempt_id),
        title: String(r.title),
        objective: String(r.objective),
        runtimePreference: String(r.runtime_preference),
        status: String(r.status),
        importedAt: r.imported_at ? String(r.imported_at) : null,
        createdAt: String(r.created_at),
        result: r.result_json ? (JSON.parse(String(r.result_json)) as ColabResultPackage) : null,
      }));
  }
}

function selectJobFields(fields: Record<string, unknown>): Record<string, unknown> {
  // Do not infer permission to send nested records or arbitrary workspace fields.
  const clean: Record<string, unknown> = {};
  if (typeof fields.market === 'string') clean.market = fields.market;
  if (Array.isArray(fields.sourceReferences)) {
    clean.sourceReferences = fields.sourceReferences.filter((item): item is string => {
      if (typeof item !== 'string' || !URL.canParse(item)) return false;
      const u = new URL(item);
      return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash;
    });
  }
  return clean;
}
