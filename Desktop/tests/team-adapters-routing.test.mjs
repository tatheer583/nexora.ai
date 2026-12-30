import test from 'node:test';
import assert from 'node:assert/strict';
import * as nx from '../dist/main/core-exports.mjs';

function makeMockAdapter(overrides = {}) {
  const runs = new Map();
  let cleaned = [];
  return {
    id: overrides.id ?? 'mock-provider',
    name: overrides.name ?? 'Mock Provider',
    category: 'direct_api',
    support: overrides.support ?? 'native',
    cleaned,
    async discover() { return overrides.discover ?? { installed: true, version: '1.0.0', detail: 'ok' }; },
    capabilities() {
      return {
        canInfer: true, canUseTools: false, canEditFiles: false, canStreamProgress: false,
        canCancel: true, canReconcile: true, canResume: false, requiresExplicitProjectGrant: false, localOnly: false,
        ...(overrides.capabilities ?? {}),
      };
    },
    async health() { return overrides.health ?? { ok: true, checkedAt: 1000, latencyMs: 12, detail: 'healthy' }; },
    async authStatus() { return overrides.auth ?? { state: 'signed_in', accountAlias: 'test-acct', billingMode: 'subscription', detail: 'ok' }; },
    async models() {
      return overrides.models ?? [{
        id: 'mock-model-1', label: 'Mock 1', reasoningLevels: ['medium', 'high'],
        contextTokens: 128000, pricingBasis: 'subscription_window', estimatedMicrosPerTask: 1000,
        sensitivity: 'cloud_standard', canEditFiles: Boolean(overrides.capabilities?.canEditFiles),
      }];
    },
    async start(input) {
      const state = {
        sessionId: input.sessionId, remoteId: 'rem-' + input.sessionId,
        status: overrides.failStart ? 'failed' : 'succeeded',
        actualModel: input.modelId, outputSummary: 'smoke ok',
        verifiedWrite: Boolean(overrides.verifiedWrite),
        usage: { inputTokens: 12, cachedInputTokens: 0, outputTokens: 8, reasoningTokens: 0, computeMinutes: 0.01, cashMicros: 0, basis: 'measured' },
      };
      runs.set(input.sessionId, state);
      return state;
    },
    async usage(sessionId) { return runs.get(sessionId)?.usage ?? null; },
    async cancel(sessionId) {
      const cur = runs.get(sessionId);
      if (cur) cur.status = 'cancelled';
      return { requested: true, confirmed: true, detail: 'cancelled' };
    },
    async reconcile(sessionId) { return runs.get(sessionId) ?? { sessionId, remoteId: null, status: 'unknown_remote', actualModel: null, outputSummary: '', verifiedWrite: false, usage: { inputTokens: null, cachedInputTokens: null, outputTokens: null, reasoningTokens: null, computeMinutes: null, cashMicros: null, basis: 'unpriced' } }; },
    async cleanup(sessionId) { cleaned.push(sessionId); runs.delete(sessionId); },
  };
}

test('adapter registry strictly separates listed_model, inference_verified, and write_verified', async () => {
  const reg = new nx.AdapterRegistry();
  const inferOnly = makeMockAdapter({ id: 'infer-only', capabilities: { canEditFiles: false } });
  const coder = makeMockAdapter({ id: 'coder-1', capabilities: { canEditFiles: true, canUseTools: true }, verifiedWrite: true });
  const failing = makeMockAdapter({ id: 'fail-1', failStart: true });
  reg.register(inferOnly);
  reg.register(coder);
  reg.register(failing);

  // Probing models MUST stop at listed_model — never auto-mark inference_verified or write_verified
  const probe = await reg.probe('infer-only');
  assert.equal(probe.verification, 'listed_model');
  assert.equal(nx.isVerifiedFor(probe.verification, 'inference_verified'), false);
  assert.equal(nx.isVerifiedFor(probe.verification, 'write_verified'), false);

  // Inference-only adapter cannot be upgraded to write_verified
  await assert.rejects(
    () => reg.verifySmoke('infer-only', 'write_verified', { sessionId: 's1', workspaceId: 'w1', taskId: 't1', modelId: 'mock-model-1', prompt: 'hi' }),
    /does not support file editing/i,
  );

  // Smoke inference succeeds and upgrades infer-only to inference_verified (still not write_verified)
  const inf = await reg.verifySmoke('infer-only', 'inference_verified', { sessionId: 's2', workspaceId: 'w1', taskId: 't1', modelId: 'mock-model-1', prompt: 'ping' });
  assert.equal(inf.verified, true);
  assert.equal(inf.state, 'inference_verified');
  assert.equal(nx.isVerifiedFor(inf.state, 'write_verified'), false);

  // Failed smoke test does not upgrade verification
  await reg.probe('fail-1');
  const failRes = await reg.verifySmoke('fail-1', 'inference_verified', { sessionId: 's3', workspaceId: 'w1', taskId: 't1', modelId: 'mock-model-1', prompt: 'ping' });
  assert.equal(failRes.verified, false);
  assert.equal(failRes.state, 'listed_model');

  // Write smoke check upgrades coder to write_verified and cancel/reconcile/cleanup work
  const wRes = await reg.verifySmoke('coder-1', 'write_verified', { sessionId: 's4', workspaceId: 'w1', taskId: 't1', modelId: 'mock-model-1', prompt: 'edit fixture' });
  assert.equal(wRes.verified, true);
  assert.equal(wRes.state, 'write_verified');
  assert.equal((await coder.reconcile('s4')).status, 'succeeded');
  assert.equal((await coder.cancel('s4')).confirmed, true);
  await coder.cleanup('s4');
  assert.deepEqual(coder.cleaned, ['s4']);
});

test('runtime catalog honestly inventories native, bridged, experimental, and inference-vs-coding boundaries', () => {
  const catalog = nx.buildRuntimeCatalog({ chromiumAvailable: true });
  const ids = new Set(catalog.map((c) => c.id));
  for (const required of [
    'local-templates', 'local-supervised-coder', 't3-code', 'codex-cli-readonly', 'codex-app-server',
    'antigravity-acp', 'local-ollama', 'openai-api', 'gemini-api', 'anthropic-api', 'openrouter-api',
    'groq-api', 'deepseek-api', 'claude-code', 'cursor', 'opencode', 'pi', 'hermes', 'openclaw',
    'copilot', 'grok', 'kimi', 'scoped-process', 'scoped-http',
  ]) {
    assert.ok(ids.has(required), `Missing catalog entry: ${required}`);
  }
  const t3 = catalog.find((c) => c.id === 't3-code');
  assert.equal(t3.verification, 'listed_model');
  assert.ok(t3.instances.includes('antigravity') && t3.instances.includes('codex') && t3.instances.includes('codex_2'));
  const directApi = catalog.find((c) => c.id === 'openai-api');
  assert.equal(directApi.capabilities.canEditFiles, false);
  assert.equal(directApi.support, 'missing_credentials');
  const claudeCode = catalog.find((c) => c.id === 'claude-code');
  assert.equal(claudeCode.support, 'bridged');
  assert.equal(claudeCode.verification, 'unavailable');
});

test('intelligent routing filters hard invariants first, respects sensitivity/quota/minSamples, and explains changes', () => {
  const candidates = [
    {
      id: 'cloud-listed-only', providerId: 't3', instanceId: 'codex', accountId: 'acct-a', modelId: 'gpt-6.3-astra',
      reasoningLevel: 'high', authorized: true, enabled: true, revoked: false, localPrivate: false,
      canEditFiles: true, verification: 'listed_model', contextTokens: 256000, quotaRemainingFraction: 0.8,
      exhausted: false, estimatedMicros: 20000, medianLatencyMs: 1200, qualityScore: 99, skills: ['coding'],
    },
    {
      id: 'cloud-exhausted', providerId: 't3', instanceId: 'codex_2', accountId: 'acct-b', modelId: 'gpt-6.2-sol',
      reasoningLevel: 'high', authorized: true, enabled: true, revoked: false, localPrivate: false,
      canEditFiles: true, verification: 'write_verified', contextTokens: 256000, quotaRemainingFraction: 0,
      exhausted: true, estimatedMicros: 20000, medianLatencyMs: 1200, qualityScore: 98, skills: ['coding'],
    },
    {
      id: 'cloud-verified-high', providerId: 't3', instanceId: 'antigravity', accountId: 'acct-g', modelId: 'gemini-4-neon',
      reasoningLevel: 'xhigh', authorized: true, enabled: true, revoked: false, localPrivate: false,
      canEditFiles: true, verification: 'write_verified', contextTokens: 1000000, quotaRemainingFraction: 0.7,
      exhausted: false, estimatedMicros: 50000, medianLatencyMs: 1800, qualityScore: 92, skills: ['coding'],
    },
    {
      id: 'local-verified-econ', providerId: 'local', instanceId: 'local-coder', accountId: 'this-device', modelId: 'supervised-worktree-v1',
      reasoningLevel: 'deterministic', authorized: true, enabled: true, revoked: false, localPrivate: true,
      canEditFiles: true, verification: 'write_verified', contextTokens: 64000, quotaRemainingFraction: 1,
      exhausted: false, estimatedMicros: 0, medianLatencyMs: 400, qualityScore: 80, skills: ['coding'],
    },
  ];
  const codingTask = {
    id: 'task-1', domain: 'coding', sensitivity: 'internal', requiresInference: false, requiresFileWrite: true,
    minContextTokens: 32000, maxCashMicros: 100000, strictCost: true,
  };

  // Quality picks cloud-verified-high (cloud-listed-only & cloud-exhausted filtered out!)
  const qDecision = nx.routeTask(candidates, codingTask, { policy: 'quality' });
  assert.equal(qDecision.selected?.id, 'cloud-verified-high');
  assert.equal(qDecision.candidates.find((c) => c.candidateId === 'cloud-listed-only').eligible, false);
  assert.equal(qDecision.candidates.find((c) => c.candidateId === 'cloud-exhausted').eligible, false);

  // Confidential task OR private_local policy strictly blocks cloud candidates
  const privDecision = nx.routeTask(candidates, { ...codingTask, sensitivity: 'confidential' }, { policy: 'quality' });
  assert.equal(privDecision.selected?.id, 'local-verified-econ');
  assert.equal(privDecision.candidates.find((c) => c.candidateId === 'cloud-verified-high').eligible, false);

  // Trace why route changed from quality -> confidential
  const diff = nx.explainRouteChange(qDecision, privDecision);
  assert.equal(diff.changed, true);
  assert.equal(diff.fromCandidate, 'cloud-verified-high');
  assert.equal(diff.toCandidate, 'local-verified-econ');
  assert.match(diff.reasons.join(' '), /confidential|private/i);

  // Pinned policy on an exhausted candidate MUST block rather than silently falling back!
  const pinnedBlocked = nx.routeTask(candidates, { ...codingTask, pinnedCandidateId: 'cloud-exhausted' }, { policy: 'pinned' });
  assert.equal(pinnedBlocked.selected, null);
  assert.match(pinnedBlocked.blockedReason, /Quota exhausted|no account rotation/i);

  // Verified history learning respects minSamples=5 (4 samples ignored; 5 samples applied)
  const poorHistory = Array.from({ length: 4 }, (_, i) => ({
    id: `h-${i}`, domain: 'coding', candidateId: 'cloud-verified-high', verifiedOk: false, latencyMs: 1800, tokens: 1000, costMicros: 50000, at: i,
  }));
  const beforeMin = nx.routeTask(candidates, codingTask, { policy: 'quality', learningEnabled: true, minSamples: 5, history: poorHistory });
  assert.equal(beforeMin.candidates.find((c) => c.candidateId === 'cloud-verified-high').usedHistory, false);
  assert.equal(beforeMin.selected?.id, 'cloud-verified-high');

  const atMin = nx.routeTask(candidates, codingTask, {
    policy: 'quality', learningEnabled: true, minSamples: 5,
    history: [...poorHistory, { id: 'h-4', domain: 'coding', candidateId: 'cloud-verified-high', verifiedOk: false, latencyMs: 1800, tokens: 1000, costMicros: 50000, at: 5 }],
  });
  assert.equal(atMin.candidates.find((c) => c.candidateId === 'cloud-verified-high').usedHistory, true);
  assert.equal(atMin.selected?.id, 'local-verified-econ');
});

test('deterministic fixture benchmark compares baseline vs intelligent routing honestly', () => {
  const report = nx.runRoutingBenchmark(5);
  assert.equal(report.environment, 'local-deterministic-fixture');
  assert.equal(report.simulatedLive, false);
  assert.equal(report.sampleSize, 20);
  assert.deepEqual(report.domains, ['research', 'coding', 'qa', 'finance']);
  assert.ok(report.intelligent.acceptancePassRate > report.baseline.acceptancePassRate);
  assert.ok(report.intelligent.tokensPerAcceptedResult < report.baseline.tokensPerAcceptedResult);
  assert.equal(report.intelligent.duplicatedEffectsCount, 0);
  assert.equal(report.intelligent.invalidEvidenceCount, 0);
});
