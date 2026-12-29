import test from 'node:test';
import assert from 'node:assert/strict';
import { BusinessService, DesktopDatabase, DirectProviderAdapter, OpenAiCompatibleAdapter, OrchestratorService,
  SecretStore, UsageService, CodexCliAdapter, resolveSingleRoute } from '../dist/main/core-exports.mjs';

function fixture(t, confirm) {
  const db = new DesktopDatabase(':memory:');
  t.after(() => db.close());
  const ws = db.ensureDefaultWorkspace();
  const keys = new SecretStore(db, null);
  const service = new OrchestratorService(db, new BusinessService(db), new UsageService(db), keys, confirm);
  const conversationId = service.createConversation(ws.id, { title: 'Fixture' }).id;
  const save = (connector, baseUrl = '') => {
    const model = db.upsertUserModel(ws.id, { connector, baseUrl, label: 'Example', modelId: 'example-v1', enabled: true });
    const secretKeyName = 'um_key_' + model.id;
    keys.setSecret(ws.id, secretKeyName, 'synthetic-credential');
    return db.upsertUserModel(ws.id, { ...model, secretKeyName });
  };
  const send = model => service.sendChatInstruction({ workspaceId: ws.id, conversationId,
    content: 'Synthetic brief', userModelId: model.id });
  return { db, ws, keys, save, service, send };
}

for (const [connector, url, body] of [
  ['openai_api', 'https://api.openai.com/v1/responses', { status: 'completed', output: [
    { type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'Model reply' }] }] }],
  ['gemini_api', 'https://generativelanguage.googleapis.com/v1beta/models/example-v1:generateContent',
    { candidates: [{ content: { parts: [{ text: 'Model reply' }] } }] }],
  ['anthropic_api', 'https://api.anthropic.com/v1/messages', { content: [{ text: 'Model reply' }] }],
  ['openai_compatible', 'https://custom.example/v1/chat/completions', { choices: [{ message: { content: 'Model reply' } }] }],
]) {
  test(connector + ' requires explicit approval and correctly parses one synthetic text response', async t => {
    let allowed = false;
    const { db, ws, keys, save, service, send } = fixture(t, () => allowed);
    let calls = 0;
    const transport = async (endpoint, init) => {
      calls++;
      assert.equal(endpoint, url);
      assert.equal(init.redirect, 'error');
      assert.match(JSON.stringify(init.headers), /synthetic-credential/);
      assert.doesNotMatch(init.body, /synthetic-credential/);
      assert.match(init.body, /Synthetic brief/);
      if (connector === 'openai_api') assert.equal(JSON.parse(init.body).store, false);
      return Response.json(body);
    };
    service.registerAdapter(connector === 'openai_compatible' ? new OpenAiCompatibleAdapter(keys, transport)
      : new DirectProviderAdapter(connector, keys, transport));
    const profile = save(connector, connector === 'openai_compatible' ? 'https://custom.example/v1' : '');
    await assert.rejects(send(profile), /External requests are off/);
    db.updateWorkspace(ws.id, { strictCostMode: false });
    await assert.rejects(send(profile), /cancelled/);
    assert.equal(calls, 0);
    allowed = true;
    const result = await send(profile);
    assert.equal(result.assistantMessage.content, 'Model reply');
    assert.equal(calls, 1);
    keys.clearWorkspaceMemory(ws.id);
    await assert.rejects(send(profile), /API key/);
    assert.equal(calls, 1);
  });
}

test('no external traffic from a stale status, mismatched approval, or unsupported connector', () => {
  for (const connector of ['claude_code','antigravity','t3','openai_api']) {
    const route = resolveSingleRoute({ requestedConnector: connector, requestedModel: 'a',
      approvedProfile: { connector, modelId: connector === 'openai_api' ? 'b' : 'a' },
      connectionStatus: { [connector]: { ready: true, status: 'ready' } } });
    assert.equal(route.blocked, true);
  }
});

test('Codex workflow requires owner opt-in and uses the selected model with a read-only prompt on stdin', async t => {
  const { db, ws, service, save } = fixture(t, () => true);
  let calls = 0;
  service.registerAdapter(new CodexCliAdapter(async (cmd, args, opts) => {
    calls++;
    assert.equal(cmd, 'codex');
    assert.ok(args.includes('read-only') && args.includes('--ephemeral') && args.includes('example-v1'));
    assert.match(opts.stdin, /Synthetic brief/);
    return { ok: true, code: 0, stderr: '', stdout: JSON.stringify({
      type: 'item.completed', item: { type: 'agent_message', text: 'Synthetic response' } }) };
  }));
  const profile = save('codex_cli');
  const flow = service.saveWorkflow(ws.id, { name: 'Fixture', description: '', triggerType: 'manual', nodes: [
    { id: 'a', order: 1, kind: 'trigger', title: 'Begin', executionHost: 'Local', dependsOn: [], status: 'queued' },
    { id: 'b', order: 2, kind: 'tool', title: 'Draft', executionHost: 'AI', dependsOn: ['a'], status: 'queued' },
  ] });
  const run = () => service.executeWorkflow(ws.id, flow.id, { inputPrompt: 'Synthetic brief', userModelId: profile.id });
  await assert.rejects(run(), /External requests are off/);
  db.updateWorkspace(ws.id, { strictCostMode: false });
  const result = await run();
  assert.equal(result.steps.at(-1).output, 'Synthetic response');
  assert.equal(calls, 1);
});
