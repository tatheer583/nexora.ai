import { randomUUID } from 'node:crypto';
import type { Actor } from '../../shared/team';
import { sanitizeSecretStrings } from '../secrets';
import { check, digest, identifier, numberIn, safeText, TeamError } from './plan';
import type { TeamStore } from './store';

/**
 * Optional, owner-approved Paperclip bridge (target baseline: Paperclip v2026.1221.0).
 * - Disabled by default (`policy.paperclip === false`); standalone Nexora requires zero Paperclip services.
 * - Uses Paperclip's published HTTP API only (never touches Paperclip's PostgreSQL directly).
 * - Keeps credentials server-side by key reference only (never exposed to browser bundles or exports).
 * - Enforces single-dispatcher authority, transactional inbox/outbox deduplication, revision monotonicity,
 *   canonical usage reconciliation (never double-counting), and non-manufacturable owner approvals.
 */
export const PAPERCLIP_TARGET_VERSION = '2026.1221.0';

export type BridgeConnectionState =
  | 'disconnected'
  | 'connected_readonly'
  | 'stale'
  | 'conflict'
  | 'unknown_remote';

export type ResourceAuthority = 'nexora' | 'paperclip';

export interface BridgeConfig {
  endpoint: string;
  serverVersion: string | null;
  credentialRef: string | null; // Server-side OS keychain reference only; never raw token!
  paperclipCompanyId: string;
  paperclipProjectId: string;
  mode: 'read_only' | 'connected_delegated';
  state: BridgeConnectionState;
  capabilities: string[];
  lastHealthAt: number | null;
  lastError: string | null;
  updatedAt: number;
}

export interface BridgeBinding {
  id: string;
  workspace: string;
  kind: 'company' | 'project' | 'goal' | 'employee' | 'issue' | 'run' | 'artifact';
  localId: string;
  remoteId: string;
  authority: ResourceAuthority;
  revision: number;
  remoteStatus: string;
  state: 'synced' | 'stale' | 'conflict' | 'unknown_remote' | 'remote_deleted';
  canonicalCashMicros: number | null;
  observations: Array<{ source: 'nexora' | 'paperclip'; eventId: string; reportedMicros: number | null; at: number }>;
  externalApprovalObserved: boolean;
  localOwnerApproved: boolean;
  updatedAt: number;
}

export interface BridgeEnvelope {
  eventId: string;
  origin: 'nexora' | 'paperclip';
  kind: 'issue_updated' | 'run_status' | 'run_usage' | 'approval_observed' | 'remote_deleted';
  bindingRemoteId: string;
  revision: number;
  causationId: string;
  emittedAt: number;
  payload: Record<string, unknown>;
}

export interface BridgeOutboxRecord {
  id: string;
  workspace: string;
  eventId: string;
  bindingId: string;
  operation: 'publish_reference' | 'query_remote_status' | 'transfer_authority';
  payload: Record<string, unknown>;
  revision: number;
  causationId: string;
  state: 'pending' | 'delivered' | 'failed' | 'unknown_remote';
  retries: number;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PaperclipHttpTransport {
  request(params: {
    url: string;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
  }): Promise<{ status: number; body: unknown }>;
}

export function validatePaperclipEndpoint(endpoint: string): string {
  check(typeof endpoint === 'string' && endpoint.trim().length > 0, 'Provide a Paperclip server URL.');
  let parsed: URL;
  try {
    parsed = new URL(endpoint.trim());
  } catch {
    throw new TeamError('Invalid Paperclip server URL.');
  }
  check(sanitizeSecretStrings(endpoint) === endpoint && !/%(?:00|0[ad])/i.test(endpoint), 'Remove secret material from the server URL.');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  check(parsed.protocol === 'https:' || (parsed.protocol === 'http:' && loopback),
    'Remote Paperclip servers must use HTTPS. Plain HTTP is allowed on loopback only.');
  check(!parsed.username && !parsed.password && !parsed.search && !parsed.hash,
    'Never embed credentials, query parameters, or fragments in the Paperclip URL.');
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

const defaultHttpTransport: PaperclipHttpTransport = {
  async request({ url, method, headers, body, timeoutMs }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        headers,
        body,
        redirect: 'error',
        signal: controller.signal,
      });
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (res.body) {
        const reader = res.body.getReader();
        try {
          while (true) {
            const {value,done} = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            check(bytes <= 2 * 1024 * 1024, 'Paperclip response exceeded the local limit.');
            chunks.push(value);
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
      }
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed: unknown = {};
      try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = { raw: text.slice(0, 500) }; }
      return { status: res.status, body: parsed };
    } finally {
      clearTimeout(timer);
    }
  },
};

export function readBridgeConfig(s: TeamStore): BridgeConfig | null {
  const [row] = s.query('SELECT body FROM team_bridge_config WHERE workspace=?', s.workspace);
  return row ? (JSON.parse(String(row.body)) as BridgeConfig) : null;
}

function writeBridgeConfig(s: TeamStore, cfg: BridgeConfig): void {
  s.run(
    `INSERT INTO team_bridge_config(workspace, state, updated, body) VALUES(?,?,?,?)
     ON CONFLICT(workspace) DO UPDATE SET state=excluded.state, updated=excluded.updated, body=excluded.body`,
    s.workspace,
    cfg.state,
    cfg.updatedAt,
    JSON.stringify(cfg),
  );
}

export function listBridgeBindings(s: TeamStore): BridgeBinding[] {
  return s
    .query('SELECT body FROM team_bridge_bindings WHERE workspace=? ORDER BY updated DESC', s.workspace)
    .map((r) => JSON.parse(String(r.body)) as BridgeBinding);
}

export function listBridgeOutbox(s: TeamStore): BridgeOutboxRecord[] {
  return s
    .query('SELECT body FROM team_bridge_outbox WHERE workspace=? ORDER BY updated DESC LIMIT 100', s.workspace)
    .map((r) => JSON.parse(String(r.body)) as BridgeOutboxRecord);
}

function saveBinding(s: TeamStore, b: BridgeBinding): void {
  s.run(
    `INSERT INTO team_bridge_bindings(workspace, id, kind, local_id, remote_id, authority, revision, state, updated, body)
     VALUES(?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(workspace, id) DO UPDATE SET
       authority=excluded.authority, revision=excluded.revision, state=excluded.state,
       updated=excluded.updated, body=excluded.body`,
    s.workspace,
    b.id,
    b.kind,
    b.localId,
    b.remoteId,
    b.authority,
    b.revision,
    b.state,
    b.updatedAt,
    JSON.stringify(b),
  );
}

function requireBridgeOptIn(s: TeamStore, actor: Actor): void {
  check(actor.role === 'owner' && actor.id === 'local-owner', 'Only the local workspace owner can configure the Paperclip bridge.');
  check(actor.workspace === s.workspace, 'Different Paperclip workspace.');
  requireBridgeEnabled(s);
}

function requireBridgeEnabled(s: TeamStore): void {
  const ws = s.db.getWorkspace(s.workspace);
  const policy = s.config().policy;
  check(ws?.role === 'owner' && !ws.globalPaused && !policy.paused && policy.enabled && policy.paperclip,
    'Enable the Paperclip bridge in an active workspace first.');
}

function resourceId(value: string): string {
  const id = identifier(value);
  check(id !== '.' && id !== '..' && sanitizeSecretStrings(id) === id, 'Choose a resource ID without credentials.');
  return id;
}

function record(data: unknown): Record<string, unknown> {
  check(data && typeof data === 'object' && !Array.isArray(data), 'Paperclip returned unexpected data.');
  return data as Record<string, unknown>;
}

// Probe the documented API and verify the selected project, not just HTTP 200.
// Only a caller-supplied, in-memory credential can authenticate these reads.
export async function probeAndConfigurePaperclip(params: {
  store: TeamStore;
  actor: Actor;
  endpoint: string;
  paperclipCompanyId: string;
  paperclipProjectId: string;
  credentialRef?: string | null;
  token?: string | null; // Used in memory only for the live header; never persisted in SQLite!
  transport?: PaperclipHttpTransport;
}): Promise<BridgeConfig> {
  const { store, actor } = params;
  requireBridgeOptIn(store, actor);
  const url = validatePaperclipEndpoint(params.endpoint);
  const companyId = resourceId(params.paperclipCompanyId);
  const projectId = resourceId(params.paperclipProjectId);
  const credRef = params.credentialRef ? resourceId(params.credentialRef) : null;
  const prior = readBridgeConfig(store);
  if (prior && listBridgeBindings(store).length) {
    check(prior.endpoint === url && prior.paperclipCompanyId === companyId && prior.paperclipProjectId === projectId,
      'Existing bindings are scoped to a different server or project. Use a separate workspace.');
  }
  const transport = params.transport ?? defaultHttpTransport;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (params.token) headers.Authorization = `Bearer ${params.token}`;
  const ensureCurrent = () => {
    requireBridgeOptIn(store, actor);
    check(digest(readBridgeConfig(store)) === digest(prior), 'Paperclip settings changed. Check the project again.');
  };
  const get = async (route:string) => {
    ensureCurrent();
    return transport.request({ url: url + '/api/' + route, method:'GET', headers, timeoutMs:5000 });
  };

  let serverVersion: string | null = null;
  const capabilities: string[] = [];
  let state: BridgeConnectionState = 'disconnected';
  let lastError: string | null = null;

  try {
    const health = await get('health');
    check(health.status === 200, `Paperclip health check returned HTTP ${health.status}.`);
    const body = record(health.body);
    check(body.status === 'ok', 'Paperclip is still starting or unavailable.');
    serverVersion = safeText(body.serverVersion ?? body.version, 40, 'Paperclip server version');
    check(serverVersion.replace(/^v/, '') === PAPERCLIP_TARGET_VERSION,
      'This Paperclip version has not been reviewed for the local adapter.');
    const project = await get('projects/' + encodeURIComponent(projectId));
    check(project.status === 200, `Cannot read this Paperclip project (HTTP ${project.status}). Check access and the project ID.`);
    const row = record(project.body);
    check(row.id === projectId && row.companyId === companyId, 'Paperclip project or company did not match.');
    capabilities.push('project-read');
    const spec = await get('openapi.json');
    if (spec.status === 200) {
      const paths = record(record(spec.body).paths);
      for (const [path, methods] of Object.entries(paths)) {
        if (!methods || typeof methods !== 'object' || !Object.hasOwn(methods, 'get')) continue;
        const route = path.replace(/^\/api\//, '/');
        if (/^\/issues\/\{[^/]+\}$/.test(route)) capabilities.push('issues');
        if (/^\/heartbeat-runs\/\{[^/]+\}$/.test(route)) capabilities.push('runs');
      }
    }
    state = 'connected_readonly';
  } catch (e) {
    state = 'disconnected';
    lastError = e instanceof TeamError ? e.message : 'Unable to read the selected Paperclip project.';
  }
  ensureCurrent();
  const now = store.clock();
  const cfg: BridgeConfig = {
    endpoint: url,
    serverVersion,
    credentialRef: credRef,
    paperclipCompanyId: companyId,
    paperclipProjectId: projectId,
    mode: 'read_only',
    state,
    capabilities,
    lastHealthAt: now,
    lastError,
    updatedAt: now,
  };
  writeBridgeConfig(store, cfg);
  store.event(actor.id, 'bridge_probe', `Paperclip ${state}${serverVersion ? ' · v' + serverVersion : ''}`);
  return cfg;
}

/**
 * Registers a scoped ID binding between a Nexora entity and a Paperclip entity.
 * Rejects conflicting remote IDs so silent cross-mapping overwrites are impossible.
 */
export function bindPaperclipResource(params: {
  store: TeamStore;
  actor: Actor;
  kind: BridgeBinding['kind'];
  localId: string;
  remoteId: string;
  authority: ResourceAuthority;
}): BridgeBinding {
  const { store, actor } = params;
  requireBridgeOptIn(store, actor);
  const config = readBridgeConfig(store);
  check(config?.state === 'connected_readonly' && config.capabilities.includes('project-read'),
    'Connect to a verified Paperclip project first.');
  check(['company','project','goal','employee','issue','run','artifact'].includes(params.kind), 'Unknown binding kind.');
  check(params.authority === 'nexora' || params.authority === 'paperclip', 'Invalid dispatcher.');
  const localId = resourceId(params.localId);
  const remoteId = resourceId(params.remoteId);
  if (params.kind === 'project') check(remoteId === config.paperclipProjectId, 'Choose the verified Paperclip project.');
  if (params.kind === 'company') check(remoteId === config.paperclipCompanyId, 'Choose the verified Paperclip company.');
  const current = listBridgeBindings(store);
  check(!current.some(b => b.localId === localId && b.kind === params.kind && b.remoteId !== remoteId),
    'Mapping conflict. This local resource already has a remote binding.');
  const existing = current.find((b) => b.remoteId === remoteId);
  if (existing) {
    if (existing.localId !== localId || existing.kind !== params.kind) {
      existing.state = 'conflict';
      existing.updatedAt = store.clock();
      saveBinding(store, existing);
      store.event(actor.id, 'bridge_conflict', 'Paperclip resource mapping conflict.');
      throw new TeamError(`Mapping conflict: remote ${remoteId} is already bound to local ${existing.localId}.`);
    }
    check(existing.authority === params.authority, 'Use an explicit authority transfer to change the dispatcher.');
    return existing;
  }
  if (params.authority === 'paperclip') ensureNoLocalLease(store, localId);
  const now = store.clock();
  const binding: BridgeBinding = {
    id: randomUUID(),
    workspace: store.workspace,
    kind: params.kind,
    localId,
    remoteId,
    authority: params.authority,
    revision: 0,
    remoteStatus: 'bound',
    state: 'synced',
    canonicalCashMicros: null,
    observations: [],
    externalApprovalObserved: false,
    localOwnerApproved: false,
    updatedAt: now,
  };
  saveBinding(store, binding);
  store.event(actor.id, 'bridge_bound', `Bound ${params.kind} (${params.authority} authoritative)`);
  return binding;
}

/**
 * Hard single-dispatcher invariant: Nexora MUST NOT dispatch a task locally when
 * Paperclip owns the execution lifecycle, or when remote state is unknown/conflicted.
 */
function ensureNoLocalLease(store: TeamStore, localId: string) {
  for (const t of store.rows('tasks', "AND status IN ('leased','running')")) {
    const g = store.get('goals', t.goal);
    check(![store.workspace, t.id, t.goal, g.project, g.trigger, t.session, t.spec.staff.id, t.spec.staff.sourceEmployee].includes(localId),
      'A local worker has an active lease. Pause or stop it before handoff.');
  }
}

const completedStates = new Set(['succeeded','completed','failed','cancelled','canceled','timed_out','done','deleted']);

export function assertLocalDispatchAllowed(store: TeamStore, ...ids: string[]): void {
  if (!ids.length) return;
  // Keep the ownership lock even if the bridge has since been turned off.
  const rows = store.query(
    'SELECT authority, state, body FROM team_bridge_bindings WHERE workspace=? AND local_id IN (' +
    ids.map(() => '?').join(',') + ')', store.workspace, ...ids);
  for (const row of rows) {
    check(row.authority === 'nexora', 'Dual execution prevented. Paperclip owns this work. Transfer authority first.');
    const b = JSON.parse(String(row.body)) as BridgeBinding;
    check((row.state === 'synced' || row.state === 'remote_deleted') &&
      (b.remoteStatus === 'bound' || completedStates.has(b.remoteStatus)),
      'Execution held. Reconcile the Paperclip binding first.');
  }
}

/**
 * Transactional inbox processor for Paperclip events:
 * - Deduplicates identical `eventId` deliveries (idempotent).
 * - Rejects conflicting payloads for an existing `eventId`.
 * - Ignores stale revisions (< binding.revision).
 * - Records clock skew anomalies without breaking monotonic revision ordering.
 * - Never allows remote `approval_observed` events to flip `localOwnerApproved = true`.
 * - Reconciles usage to ONE canonical charge + linked observations (never sums both sides).
 * - Preserves Nexora data on `remote_deleted` while flagging `remote_deleted` state.
 */
export function ingestPaperclipEvent(
  store: TeamStore,
  envelope: BridgeEnvelope,
): { applied: boolean; duplicate: boolean; status: string; binding: BridgeBinding } {
  requireBridgeEnabled(store);
  check(envelope.origin === 'paperclip', 'Unknown bridge origin.');
  const eventId = identifier(envelope.eventId);
  const remoteId = identifier(envelope.bindingRemoteId);
  const rev = numberIn(envelope.revision, 1, 1e9);
  const now = store.clock();
  const payloadHash = digest(envelope);

  const [seen] = store.query('SELECT payload_hash, status FROM team_bridge_inbox WHERE workspace=? AND event_id=?', store.workspace, eventId);
  const matches = listBridgeBindings(store).filter(b => b.remoteId === remoteId);
  check(matches.length === 1, 'Unknown or ambiguous Paperclip binding.');
  const binding = matches[0];
  check(binding, `Unknown Paperclip binding for remote ${remoteId}.`);

  if (seen) {
    check(String(seen.payload_hash) === payloadHash, `Tampered duplicate bridge event ${eventId}.`);
    return { applied: false, duplicate: true, status: String(seen.status), binding };
  }

  // Flag excessive clock skew (> 5 minutes) in audit trail without rejecting monotonic revisions
  const skewMs = Math.abs(now - envelope.emittedAt);
  if (skewMs > 300_000) {
    store.event('paperclip-bridge', 'bridge_clock_skew', `Skew ${Math.round(skewMs / 1000)}s on event ${eventId}`);
  }

  if (rev <= binding.revision) {
    store.run(
      'INSERT INTO team_bridge_inbox VALUES(?,?,?,?,?,?,?)',
      store.workspace, eventId, binding.id, rev, payloadHash, 'stale_ignored', now,
    );
    return { applied: false, duplicate: false, status: 'stale_ignored', binding };
  }

  let appliedStatus = 'applied';
  if (envelope.kind === 'remote_deleted') {
    binding.state = 'remote_deleted';
    binding.remoteStatus = 'deleted';
    appliedStatus = 'remote_deleted_preserved_local';
  } else if (envelope.kind === 'approval_observed') {
    // External state can NEVER manufacture a Nexora owner approval!
    binding.externalApprovalObserved = true;
    // localOwnerApproved stays unchanged (false unless explicitly approved inside Nexora)
    appliedStatus = 'external_observation_only';
  } else if (envelope.kind === 'run_usage') {
    const micros = typeof envelope.payload.cashMicros === 'number' && Number.isSafeInteger(envelope.payload.cashMicros) && envelope.payload.cashMicros >= 0
      ? envelope.payload.cashMicros
      : null;
    binding.observations.push({ source: 'paperclip', eventId, reportedMicros: micros, at: now });
    // Canonical charge: set ONCE from the authoritative executor; later/secondary readings stay observations only!
    if (binding.canonicalCashMicros === null && binding.authority === 'paperclip' && micros !== null) {
      binding.canonicalCashMicros = micros;
    }
    appliedStatus = 'usage_reconciled';
  } else if (envelope.kind === 'run_status' || envelope.kind === 'issue_updated') {
    const nextStatus = typeof envelope.payload.status === 'string' ? safeText(envelope.payload.status, 48, 'remote status') : 'updated';
    binding.remoteStatus = nextStatus;
    binding.state = nextStatus === 'unknown_remote' ? 'unknown_remote' : 'synced';
  }

  binding.revision = rev;
  binding.updatedAt = now;
  saveBinding(store, binding);
  store.run(
    'INSERT INTO team_bridge_inbox VALUES(?,?,?,?,?,?,?)',
    store.workspace, eventId, binding.id, rev, payloadHash, appliedStatus, now,
  );
  store.event('paperclip-bridge', 'bridge_inbox', `${envelope.kind} rev ${rev} → ${appliedStatus}`);
  return { applied: true, duplicate: false, status: appliedStatus, binding };
}

/**
 * Enqueues a transactional outbox message with minimal approved fields only
 * (never emits credentials, private finance receipts, or raw customer secrets).
 */
export function enqueueBridgeOutbox(params: {
  store: TeamStore;
  actor: Actor;
  bindingId: string;
  operation: BridgeOutboxRecord['operation'];
  payload: Record<string, unknown>;
  causationId: string;
}): BridgeOutboxRecord {
  const { store, actor } = params;
  requireBridgeOptIn(store, actor);
  const binding = listBridgeBindings(store).find((b) => b.id === identifier(params.bindingId));
  check(binding, 'Bridge binding not found.');
  const serialized = JSON.stringify(params.payload);
  check(sanitizeSecretStrings(serialized) === serialized, 'Outbox payload contains forbidden secret material.');

  const now = store.clock();
  const record: BridgeOutboxRecord = {
    id: randomUUID(),
    workspace: store.workspace,
    eventId: randomUUID(),
    bindingId: binding.id,
    operation: params.operation,
    payload: params.payload,
    revision: binding.revision + 1,
    causationId: identifier(params.causationId),
    state: 'pending',
    retries: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
  store.run(
    'INSERT INTO team_bridge_outbox VALUES(?,?,?,?,?,?)',
    store.workspace, record.id, record.eventId, record.state, now, JSON.stringify(record),
  );
  return record;
}

/**
 * Dispatches a pending outbox item. If the network times out or fails after dispatch,
 * transitions the binding & outbox entry to `unknown_remote` rather than silently retrying
 * or re-executing locally! Caller must call `reconcileRemoteBinding` before any retry.
 */
export async function flushBridgeOutboxItem(params: {
  store: TeamStore;
  outboxId: string;
  token?: string | null;
  transport?: PaperclipHttpTransport;
}): Promise<BridgeOutboxRecord> {
  const { store } = params;
  const cfg = readBridgeConfig(store);
  requireBridgeEnabled(store);
  check(cfg && cfg.state !== 'disconnected', 'Paperclip bridge is disconnected.');
  const [row] = store.query('SELECT body FROM team_bridge_outbox WHERE workspace=? AND id=?', store.workspace, identifier(params.outboxId));
  check(row, 'Outbox record not found.');
  const rec = JSON.parse(String(row.body)) as BridgeOutboxRecord;
  if (rec.state === 'delivered') return rec;
  check(rec.state !== 'unknown_remote', 'Remote outcome is unknown; query remote status before retrying.');

  // An adapter contract test may supply an isolated transport. The product
  // connects in read-only mode and has no approved event publishing route.
  check(params.transport && !params.token, 'Paperclip is read-only. Event publishing is disabled.');
  const binding = listBridgeBindings(store).find((b) => b.id === rec.bindingId);
  check(binding, 'Bridge binding missing.');
  const transport = params.transport ?? defaultHttpTransport;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': rec.eventId,
  };
  if (params.token) headers.Authorization = `Bearer ${params.token}`;

  const now = store.clock();
  try {
    const res = await transport.request({
      url: `${cfg.endpoint}/api/v1/events`,
      method: 'POST',
      headers,
      body: JSON.stringify({
        eventId: rec.eventId,
        origin: 'nexora',
        operation: rec.operation,
        remoteId: binding.remoteId,
        revision: rec.revision,
        causationId: rec.causationId,
        payload: rec.payload,
      }),
      timeoutMs: 5000,
    });
    if (res.status >= 200 && res.status < 300) {
      rec.state = 'delivered';
      rec.lastError = null;
    } else if (res.status >= 500 || res.status === 408) {
      rec.state = 'unknown_remote';
      rec.lastError = `Ambiguous HTTP ${res.status}; reconcile before retry.`;
      binding.state = 'unknown_remote';
      binding.updatedAt = now;
      saveBinding(store, binding);
    } else {
      rec.state = 'failed';
      rec.lastError = `Rejected with HTTP ${res.status}.`;
    }
  } catch (e) {
    // Dropped connection / timeout after potential acceptance -> unknown_remote!
    rec.state = 'unknown_remote';
    rec.retries += 1;
    rec.lastError = sanitizeSecretStrings(e instanceof Error ? e.message : 'Transport timeout').slice(0, 180);
    binding.state = 'unknown_remote';
    binding.updatedAt = now;
    saveBinding(store, binding);
    cfg.state = 'unknown_remote';
    cfg.updatedAt = now;
    writeBridgeConfig(store, cfg);
  }
  rec.updatedAt = now;
  store.run(
    'UPDATE team_bridge_outbox SET state=?, updated=?, body=? WHERE workspace=? AND id=?',
    rec.state, now, JSON.stringify(rec), store.workspace, rec.id,
  );
  return rec;
}

/**
 * Queries Paperclip remote status to resolve `unknown_remote` before any retry or handoff.
 */
export async function reconcileRemoteBinding(params: {
  store: TeamStore;
  bindingId: string;
  token?: string | null;
  transport?: PaperclipHttpTransport;
}): Promise<BridgeBinding> {
  const { store } = params;
  const cfg = readBridgeConfig(store);
  requireBridgeEnabled(store);
  check(cfg && cfg.state !== 'disconnected' && cfg.capabilities.includes('project-read'),
    'Verify the Paperclip project before checking a binding.');
  const binding = listBridgeBindings(store).find(b => b.id === identifier(params.bindingId));
  check(binding, 'Bridge binding not found.');
  check(binding.kind === 'run' || binding.kind === 'issue' || binding.kind === 'project',
    'Live status is supported for project, run and issue bindings only.');
  const route = {run:'heartbeat-runs',issue:'issues',project:'projects'}[binding.kind];
  const transport = params.transport ?? defaultHttpTransport;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (params.token) headers.Authorization = `Bearer ${params.token}`;
  const endpoint = validatePaperclipEndpoint(cfg.endpoint);
  const url = endpoint + '/api/' + route + '/' + encodeURIComponent(resourceId(binding.remoteId));
  const res = await transport.request({
    url, method:'GET', headers, timeoutMs:5000,
  }).catch(() => ({status:0,body:null}));
  // A response cannot overwrite intervening owner actions, a disabled
  // bridge, a newer remote revision or a switch of server/company.
  requireBridgeEnabled(store);
  const latest = listBridgeBindings(store).find(b => b.id === binding.id);
  check(latest && digest(latest) === digest(binding) && digest(readBridgeConfig(store)) === digest(cfg),
    'The binding changed. Refresh before reconciling.');
  const now = store.clock();
  const body = res.body && typeof res.body === 'object' ? res.body as Record<string, unknown> : null;
  const matches = body?.id === binding.remoteId && body?.companyId === cfg.paperclipCompanyId &&
    (binding.kind !== 'project' || binding.remoteId === cfg.paperclipProjectId) &&
    (binding.kind === 'project' || body.projectId === cfg.paperclipProjectId ||
      (binding.kind === 'run' && body.projectId == null));
  if (res.status === 200 && matches && typeof body?.status === 'string' &&
      /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(body.status) && sanitizeSecretStrings(body.status) === body.status) {
    binding.remoteStatus = body.status.toLowerCase();
    binding.state = binding.remoteStatus === 'unknown_remote' ? 'unknown_remote' : 'synced';
    cfg.state = 'connected_readonly';
    cfg.updatedAt = now;
    writeBridgeConfig(store, cfg);
  } else {
    // Missing access, an ambiguous 404, or a different resource is insufficient
    // evidence for resuming work locally. Only a deletion event confirms deletion.
    binding.state = 'unknown_remote';
    binding.remoteStatus = 'unknown_remote';
  }
  binding.updatedAt = now;
  saveBinding(store, binding);
  store.event('paperclip-bridge', 'bridge_reconciled', `Checked ${binding.kind} · ${binding.state}`);
  return binding;
}

/**
 * Explicit, owner-authorized authority transfer.
 * Refuses transfer while remote state is `running`, `unknown_remote`, or `conflict`.
 */
export function transferBridgeAuthority(params: {
  store: TeamStore;
  actor: Actor;
  bindingId: string;
  toAuthority: ResourceAuthority;
  reason: string;
}): BridgeBinding {
  const { store, actor } = params;
  requireBridgeOptIn(store, actor);
  const binding = listBridgeBindings(store).find((b) => b.id === identifier(params.bindingId));
  check(binding, 'Bridge binding not found.');
  check(params.toAuthority === 'paperclip' || params.toAuthority === 'nexora', 'Invalid dispatcher.');
  if (params.toAuthority === 'paperclip') ensureNoLocalLease(store, binding.localId);
  check(binding.authority !== params.toAuthority, `Authority is already ${params.toAuthority}.`);
  check(
    binding.state === 'synced' || binding.state === 'remote_deleted',
    `Cannot transfer authority while binding is ${binding.state}. Reconcile first.`,
  );
  check(
    completedStates.has(binding.remoteStatus) || (params.toAuthority === 'paperclip' && binding.remoteStatus === 'bound'),
    `Cannot transfer authority while remote run is active (${binding.remoteStatus}).`,
  );
  const reason = safeText(params.reason, 240, 'transfer reason');
  const prev = binding.authority;
  binding.authority = params.toAuthority;
  binding.revision += 1;
  binding.updatedAt = store.clock();
  saveBinding(store, binding);
  store.event(actor.id, 'bridge_authority_transfer', `${binding.kind}: ${prev} → ${params.toAuthority} (${reason})`);
  return binding;
}
