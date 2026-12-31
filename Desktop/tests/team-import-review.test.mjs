import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLegacyPhoneNotesText as parse } from '../dist/main/core-exports.mjs';
import { makeTeam } from './team-fixture.mjs';

const original = { title: 'Call plan', notes: 'First item', done: true, app: 'ChatGPT' };
function review(f, items, conflictPolicy = 'skip') {
  const plan = f.cmd({op:'phone-import-preview', items, conflictPolicy});
  const apply = (input = items) => f.cmd({op:'phone-import-apply', items:input, conflictPolicy, digest:plan.importDigest});
  return {plan, apply};
}
function documents(f) {
  return f.db.conn.prepare("SELECT * FROM knowledge_docs WHERE workspace_id=? AND source_ref LIKE 'phone-note:%'").all(f.ws.id);
}

test('title-only and CRLF Markdown preserve the heading without inventing a provider or completion status', t => {
  const f = makeTeam(t);
  for (const text of ['# Example task\n\n','\uFEFF# Example task\r\n\r\n','# Example task']) {
    const [item] = parse(text, 'nexora-task.md');
    assert.equal(item.title, 'Example task');
    assert.equal(item.app, null);
    assert.equal(item.done, null);
  }
  const items = parse('# Launch\r\n\r\nCheck flour inventory.');
  const {plan, apply} = review(f, items);
  assert.equal(plan.items[0].app, null);
  assert.equal(documents(f).length, 0);
  assert.equal(apply().imported, 1);
  const [doc] = documents(f);
  assert.match(doc.content, /Check flour inventory/);
  assert.doesNotMatch(doc.content, /Gemini|ChatGPT|Claude|status: (open|done)/);
});

test('phone exports are validated as text and never silently coerce invalid JSON or oversize input', t => {
  const f = makeTeam(t);
  assert.throws(() => parse('{"notes":"private"}', 'tasks.json'), /JSON/);
  assert.throws(() => parse('oops', 'tasks.json'), /JSON/);
  assert.throws(() => parse('[{"title":"private"'), e => !e.message.includes('private'));
  for (const bad of [{notes:{}}, {notes:123}, {app:['Gemini']}, {done:'false'}, {extra:true}]) {
    assert.throws(() => review(f, [{...original,...bad}]));
  }
  const big = Array.from({length:5}, (_, i) => ({...original,title:'Item '+i, notes:'ک'.repeat(15000)}));
  assert.throws(() => parse(JSON.stringify(big)), /128/);
  assert.throws(() => review(f, big), /128/);
  assert.equal(documents(f).length, 0);
});

test('review binds provider, done status and content and imports only passive references', t => {
  const f = makeTeam(t);
  const {apply} = review(f, [original]);
  for (const change of [{app:'Gemini'},{done:false},{notes:'New item'},{title:'CALL PLAN'}]) {
    assert.throws(() => apply([{...original, ...change}]), /preview changed/i);
    assert.equal(documents(f).length, 0);
  }
  assert.equal(apply().imported, 1);
  const [doc] = documents(f);
  assert.equal(doc.scope,'imported_source');
  assert.equal(doc.trusted,0);
  assert.match(doc.content, /ChatGPT[\s\S]*done/);
  assert.throws(() => apply(), /preview changed/i);
});

test('duplicate review handles same-batch collisions, reserved suffixes, long titles and replay', t => {
  const f = makeTeam(t);
  const second = {...original, title:'CALL PLAN', notes:'Different details'};
  const a = review(f, [original,second]);
  assert.deepEqual(a.plan.items.map(i=>i.action), ['import','skip']);
  assert.equal(a.plan.duplicateCount, 1);
  assert.equal(a.apply().skipped, 1);
  const b = review(f, [second,second], 'rename');
  assert.equal(b.plan.duplicateCount, 2);
  assert.equal(b.apply().imported, 2);
  assert.throws(() => b.apply(), /preview changed/i);
  const long = {...original, title:'x'.repeat(130)+'🍨'.repeat(5)};
  const c = review(f,[long,long,long],'rename');
  assert.equal(c.apply().imported,3);
  const names = documents(f).map(row => row.title.toLowerCase());
  assert.equal(new Set(names).size, 6);
  assert.ok(names.every(name=>name.length<=140 && !name.includes('\uFFFD')));
  assert.equal(review(f, [second]).plan.duplicateCount, 1);
});
