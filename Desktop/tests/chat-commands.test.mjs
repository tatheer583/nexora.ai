import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { BusinessService, CodexBrowserLogin, DesktopDatabase, OrchestratorService, SecretStore, UsageService,
  chatAction, validCodexLoginUrl } from '../dist/main/core-exports.mjs';

test('commands select available profiles, excluding unsupported and keyless hosted profiles', () => {
  const owl = { enabled: true, label: 'My Owl', id: 'a', modelId: 'owl:tiny', connector: 'local_ollama' };
  const profiles = [owl, { ...owl, label: 'Held', connector: 'claude_code' }, { ...owl, enabled: false, label: 'Paused' }];
  const parse = text => chatAction(text, profiles, []);
  assert.deepEqual(parse('/model MY  OWL'), { kind: 'model', value: 'um:a' });
  assert.equal(parse('/model owl:tiny').value, 'um:a');
  for (const x of ['Held','Paused','missing']) assert.equal(parse('/model ' + x).kind, 'error');
  profiles.push({ ...owl, id: 'external', connector: 'openai_api', label: 'Remote' });
  assert.equal(parse('/model Remote').kind, 'error');
  profiles.at(-1).hasSecret = true;
  assert.equal(parse('/model Remote').value, 'um:external');
  profiles.push({ ...owl, id: 'b' });
  assert.equal(parse('/model owl:tiny').kind, 'error');
  assert.equal(parse('/model offline').value, 'offline_fixture');
  assert.equal(parse('/model default').value, '');
  assert.equal(parse('/model add').kind, 'connections');
  assert.equal(parse('/usage').kind, 'usage');
  assert.equal(parse('/usage other').kind, 'error');
  assert.deepEqual(parse('//file'), { kind: 'message', value: '/file' });
  assert.equal(parse('explain /usage').kind, 'message');
});

test('custom agents must be active and belong to the workspace at dispatch time', async t => {
  const db = new DesktopDatabase(':memory:');
  t.after(() => db.close());
  const ws = db.ensureDefaultWorkspace();
  const business = new BusinessService(db);
  const orch = new OrchestratorService(db, business, new UsageService(db), new SecretStore(db, null));
  const agent = business.createEmployee(ws.id, { name: 'Nova Finch', roleLabel: 'Editor',
    instructions: 'Summarize in two sentences.', responsibilities: 'Review drafts' });
  const conv = orch.createConversation(ws.id, { title: 'Draft' });
  const request = { workspaceId: ws.id, conversationId: conv.id, agentId: agent.id,
    connector: 'offline_fixture', model: 'offline-template', content: 'Review a draft' };
  assert.equal(chatAction('/agent new', [], []).kind, 'studio');
  assert.equal(chatAction('/agent Nova Finch', [], [agent]).kind, 'error');
  await assert.rejects(orch.sendChatInstruction(request), /unavailable/);
  await assert.rejects(orch.sendChatInstruction({ ...request, agentId: 'other-workspace' }), /unavailable/);
  assert.equal(orch.listMessages(ws.id, conv.id).length, 0);
  const active = business.updateEmployee(ws.id, agent.id, { active: true }, 'Owner activated');
  assert.equal(chatAction('/agent nova finch', [], [active]).value, agent.id);
  const turn = await orch.sendChatInstruction(request);
  assert.equal(turn.assistantMessage.employeeName, 'Nova Finch');
  business.revokeEmployee(ws.id, agent.id);
  await assert.rejects(orch.sendChatInstruction(request), /unavailable/);
  assert.equal(orch.listMessages(ws.id, conv.id).length, 2);
});

const authUrl = 'https://auth.openai.com/oauth/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback';
test('only the Codex authorization origin and local callback may open', () => {
  assert.equal(validCodexLoginUrl(authUrl), true);
  for (const url of [null, 'file:///tmp', authUrl.replace('https:', 'http:'), authUrl.replace('localhost','evil.invalid'),
    authUrl.replace('openai.com','openai.com.example'), authUrl + '&redirect_uri=bad', authUrl.replace('authorize','other')]) {
    assert.equal(validCodexLoginUrl(url), false);
  }
});

function fakeServer() {
  const stdin = new PassThrough(), stdout = new PassThrough();
  const requests = [];
  stdin.on('data', data => requests.push(JSON.parse(String(data))));
  return Object.assign(new EventEmitter(), { stdin, stdout, requests, killed: false,
    kill() { this.killed = true; },
    reply(data) { stdout.write(JSON.stringify(data) + '\n'); } });
}

test('Codex opens only once and requires matching completion and confirmed account', async () => {
  const s = fakeServer(), opened = [];
  const login = new CodexBrowserLogin(async url => { opened.push(url); }, () => s);
  const result = login.start();
  assert.equal((await login.start()).signedIn, false);
  s.reply({ id: 1, result: {} });
  s.reply({ id: 2, result: { account: null } });
  s.reply({ id: 3, result: { type: 'chatgpt', loginId: 'test', authUrl } });
  assert.deepEqual(opened, [authUrl]);
  const done = loginId => s.reply({ method: 'account/login/completed', params: { loginId, success: true } });
  done('wrong');
  assert.equal(s.requests.at(-1).method, 'account/login/start');
  done('test');
  assert.equal(s.requests.at(-1).method, 'account/read');
  s.reply({ id: 4, result: { account: { type: 'chatgpt', email: 'redacted' } } });
  const status = await result;
  assert.equal(status.signedIn, true);
  assert.doesNotMatch(JSON.stringify(status), /redacted|redirect_uri/);
  assert.equal(s.killed, true);
});

test('existing credentials are never replaced, cancellation and failure close the child', async () => {
  for (const mode of ['chatgpt', 'apiKey', 'cancel', 'error', 'timeout']) {
    const s = fakeServer();
    let opens = 0;
    const login = new CodexBrowserLogin(async () => { opens++; }, () => s, 30);
    const result = login.start();
    s.reply({ id: 1, result: {} });
    if (mode === 'cancel') login.cancel();
    else if (mode === 'error') s.emit('error', new Error('private'));
    else if (mode !== 'timeout') s.reply({ id: 2, result: { account: { type: mode } } });
    const status = await result;
    assert.equal(status.signedIn, mode === 'chatgpt');
    assert.doesNotMatch(status.message, /private/);
    assert.equal(s.killed, true);
    assert.equal(opens, 0);
    assert.equal(s.requests.some(req => req.method === 'account/login/start'), false);
  }
});
