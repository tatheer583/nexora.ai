import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as nx from '../dist/main/core-exports.mjs';

/**
 * Local loopback mock Paperclip server implementing published HTTP API surfaces
 * for v2026.1221.0 contract verification. Explicitly a local mock (NOT a live Paperclip host).
 */
async function startMockPaperclip(t) {
  let dropNextEvent = false;
  let remoteRunStatus = 'completed';
  const receivedEvents = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/api/health' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status:'ok', version: '2026.1221.0', mode: 'mock-loopback' }));
        return;
      }
      if (req.url === '/api/projects/pc-proj-1' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id:'pc-proj-1', companyId:'pc-co-1' }));
        return;
      }
      if (req.url === '/api/openapi.json' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({paths:{'/api/issues/{id}':{get:{}},'/api/heartbeat-runs/{runId}':{get:{}}}}));
        return;
      }
      if (req.url?.startsWith('/api/heartbeat-runs/') && req.method === 'GET') {
        if (remoteRunStatus === 'missing') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: req.url.split('/').pop(), status: remoteRunStatus, companyId:'pc-co-1', projectId:'pc-proj-1' }));
        return;
      }
      if (req.url === '/api/v1/events' && req.method === 'POST') {
        if (dropNextEvent) {
          dropNextEvent = false;
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'transient gateway drop' }));
          return;
        }
        receivedEvents.push(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ accepted: true }));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unknown route' }));
    });
  });
  await new Promise((resolve) => server.listen({ host: '127.0.0.1', port: 0 }, resolve));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}`;
  t.after(() => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }));
  return {
    url,
    receivedEvents,
    setDropNextEvent: (v) => { dropNextEvent = v; },
    setRemoteRunStatus: (s) => { remoteRunStatus = s; },
  };
}

test('standalone Nexora starts and runs with Paperclip disabled and zero external traffic', () => {
  const db = new nx.DesktopDatabase(':memory:');
  try {
    const ws = db.ensureDefaultWorkspace().id;
    const team = new nx.TeamEngine(db);
    const status = team.command(nx.localOwner(ws), { op: 'bridge-status' });
    assert.equal(status.enabled, false);
    assert.equal(status.config, null);
    assert.equal(status.bindingsCount, 0);
    // Endpoint validation blocks insecure remote HTTP, credentials in URL, and query strings
    assert.throws(() => nx.validatePaperclipEndpoint('http://paperclip.example.com'), /HTTPS/i);
    assert.throws(() => nx.validatePaperclipEndpoint('https://user:pass@paperclip.example.com'), /credentials/i);
    assert.throws(() => nx.validatePaperclipEndpoint('http://127.0.0.1:8080/?token=abc'), /query/i);
  } finally {
    db.close();
  }
});

test('Paperclip bridge: loopback mock probe, single-dispatcher authority, dedupe, stale/skew, non-forged approval, canonical usage, unknown_remote reconciliation, and safe authority transfer', async (t) => {
  const mock = await startMockPaperclip(t);
  const db = new nx.DesktopDatabase(':memory:');
  let now = 1_767_100_000_000;
  const team = new nx.TeamEngine(db, { clock: () => now });
  const ws = db.ensureDefaultWorkspace().id;
  const owner = nx.localOwner(ws);
  const store = team.store(ws);
  t.after(() => { team.stop(); db.close(); });

  // Disabled by default -> probing must fail closed until owner opts in
  await assert.rejects(
    () => nx.probeAndConfigurePaperclip({ store, actor: owner, endpoint: mock.url, paperclipCompanyId: 'pc-co-1', paperclipProjectId: 'pc-proj-1' }),
    /Enable the Paperclip bridge/i,
  );

  team.command(owner, { op: 'policy', patch: { enabled: true, paperclip: true } });

  // Probe real loopback mock server (credential kept in memory only, never persisted)
  const cfg = await nx.probeAndConfigurePaperclip({
    store,
    actor: owner,
    endpoint: mock.url,
    paperclipCompanyId: 'pc-co-1',
    paperclipProjectId: 'pc-proj-1',
    credentialRef: 'paperclip_key_ref',
    token: 'mock-ephemeral-token-never-saved',
  });
  assert.equal(cfg.state, 'connected_readonly');
  assert.equal(cfg.serverVersion, '2026.1221.0');
  assert.ok(cfg.capabilities.includes('issues'));
  assert.ok(!JSON.stringify(nx.readBridgeConfig(store)).includes('mock-ephemeral-token-never-saved'));

  // Bind an imported Paperclip run (Paperclip owns execution lifecycle)
  const binding = nx.bindPaperclipResource({
    store, actor: owner, kind: 'run', localId: 'local-goal-1', remoteId: 'pc-run-42', authority: 'paperclip',
  });
  assert.equal(binding.authority, 'paperclip');

  // Single-dispatcher invariant: Nexora MUST block local dispatch for Paperclip-owned resource (no dual execution!)
  assert.throws(() => nx.assertLocalDispatchAllowed(store, 'local-goal-1'), /Dual execution prevented/i);

  // Mapping conflict: binding same remoteId to a DIFFERENT localId fails and marks conflict
  assert.throws(
    () => nx.bindPaperclipResource({ store, actor: owner, kind: 'run', localId: 'local-goal-other', remoteId: 'pc-run-42', authority: 'paperclip' }),
    /Mapping conflict/i,
  );

  // Inbox event 1: Paperclip reports run_status running (rev 2)
  const ev1 = {
    eventId: 'pc-ev-1', origin: 'paperclip', kind: 'run_status', bindingRemoteId: 'pc-run-42',
    revision: 2, causationId: 'c-1', emittedAt: now, payload: { status: 'running' },
  };
  const r1 = nx.ingestPaperclipEvent(store, ev1);
  assert.equal(r1.applied, true);
  assert.equal(r1.duplicate, false);
  assert.equal(r1.binding.remoteStatus, 'running');

  // Duplicate delivery of exact same eventId is idempotent
  const r1Dup = nx.ingestPaperclipEvent(store, ev1);
  assert.equal(r1Dup.applied, false);
  assert.equal(r1Dup.duplicate, true);

  // Tampered payload with same eventId is rejected
  assert.throws(() => nx.ingestPaperclipEvent(store, { ...ev1, payload: { status: 'forged' } }), /Tampered duplicate/i);

  // Stale revision (< 2) is ignored safely
  const stale = nx.ingestPaperclipEvent(store, {
    eventId: 'pc-ev-stale', origin: 'paperclip', kind: 'run_status', bindingRemoteId: 'pc-run-42',
    revision: 1, causationId: 'c-0', emittedAt: now, payload: { status: 'queued' },
  });
  assert.equal(stale.applied, false);
  assert.equal(stale.status, 'stale_ignored');

  // External approval observation CANNOT manufacture a Nexora owner decision!
  const appr = nx.ingestPaperclipEvent(store, {
    eventId: 'pc-ev-appr', origin: 'paperclip', kind: 'approval_observed', bindingRemoteId: 'pc-run-42',
    revision: 3, causationId: 'c-3', emittedAt: now + 600_000, // Also tests >5min clock skew handling
    payload: { approved: true },
  });
  assert.equal(appr.status, 'external_observation_only');
  assert.equal(appr.binding.externalApprovalObserved, true);
  assert.equal(appr.binding.localOwnerApproved, false);

  // Usage reconciliation: canonical charge set ONCE; secondary reading linked as observation (NEVER summed!)
  const u1 = nx.ingestPaperclipEvent(store, {
    eventId: 'pc-ev-u1', origin: 'paperclip', kind: 'run_usage', bindingRemoteId: 'pc-run-42',
    revision: 4, causationId: 'c-4', emittedAt: now, payload: { cashMicros: 25000 },
  });
  assert.equal(u1.binding.canonicalCashMicros, 25000);
  const u2 = nx.ingestPaperclipEvent(store, {
    eventId: 'pc-ev-u2', origin: 'paperclip', kind: 'run_usage', bindingRemoteId: 'pc-run-42',
    revision: 5, causationId: 'c-5', emittedAt: now, payload: { cashMicros: 25000 },
  });
  assert.equal(u2.binding.canonicalCashMicros, 25000); // Still 25000, NOT 50000!
  assert.equal(u2.binding.observations.length, 2);

  // Cannot transfer authority while remote run is still 'running'
  assert.throws(
    () => nx.transferBridgeAuthority({ store, actor: owner, bindingId: binding.id, toAuthority: 'nexora', reason: 'Too early' }),
    /remote run is active/i,
  );

  // Outbox delivery failure -> transitions to unknown_remote and refuses blind retry
  const out = nx.enqueueBridgeOutbox({
    store, actor: owner, bindingId: binding.id, operation: 'publish_reference',
    payload: { localGoalId: 'local-goal-1', status: 'mirrored' }, causationId: 'cause-out-1',
  });
  mock.setDropNextEvent(true);
  await assert.rejects(nx.flushBridgeOutboxItem({ store, outboxId:out.id }), /read-only/i);
  const dropped = await nx.flushBridgeOutboxItem({ store, outboxId: out.id, transport:{
    async request({url,headers,body,method}) {
      assert.equal(new URL(url).origin,mock.url);
      const res=await fetch(url,{headers,body,method,redirect:'error'});
      return {status:res.status,body:await res.json()};
    },
  }});
  assert.equal(dropped.state, 'unknown_remote');
  await assert.rejects(() => nx.flushBridgeOutboxItem({ store, outboxId: out.id }), /query remote status before retrying/i);

  // Reconcile remote status via real loopback mock GET /api/heartbeat-runs/pc-run-42 -> completed & synced
  mock.setRemoteRunStatus('completed');
  const reconciled = await nx.reconcileRemoteBinding({ store, bindingId: binding.id });
  assert.equal(reconciled.state, 'synced');
  assert.equal(reconciled.remoteStatus, 'completed');

  // Now explicit owner authority transfer succeeds, allowing local Nexora dispatch!
  const transferred = nx.transferBridgeAuthority({
    store, actor: owner, bindingId: binding.id, toAuthority: 'nexora', reason: 'Remote completed; taking local review ownership',
  });
  assert.equal(transferred.authority, 'nexora');
  assert.doesNotThrow(() => nx.assertLocalDispatchAllowed(store, 'local-goal-1'));

  // Remote deletion preserves Nexora local record while surfacing remote_deleted state
  const del = nx.ingestPaperclipEvent(store, {
    eventId: 'pc-ev-del', origin: 'paperclip', kind: 'remote_deleted', bindingRemoteId: 'pc-run-42',
    revision: 10, causationId: 'c-10', emittedAt: now, payload: {},
  });
  assert.equal(del.binding.state, 'remote_deleted');
  assert.equal(del.binding.localId, 'local-goal-1');
});
