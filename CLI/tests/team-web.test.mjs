import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';

test('an extracted CLI carries just the reviewed browser client without a Desktop checkout', async t => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'nexora-standalone-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const cli = path.join(root,'nexora.mjs');
  fs.copyFileSync(path.join(import.meta.dirname, '../dist/nexora.mjs'),cli);
  const run = action => JSON.parse(execFileSync(process.execPath,
    [cli,'team',action,'--db',path.join(root,'studio.sqlite'),'--json'],
    {cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe']}));
  run('init');
  const doctor = run('doctor');
  assert.ok(doctor.webClient, 'Standalone browser assets must be embedded');
  const { buildWebClient } = await import('../../Desktop/scripts/team-web.mjs');
  const expected = await buildWebClient();
  assert.deepEqual(Object.keys(expected).sort(), ['/','/team.css','/team.js']);
  assert.match(expected['/'], /src="\/team.js"/);
  assert.match(expected['/'], /href="\/team.css"/);
  for (const [route, bytes] of Object.entries(expected)) {
    assert.equal(doctor.webClient[route], createHash('sha256').update(bytes).digest('hex'));
  }
  assert.deepEqual(Object.keys(doctor.webClient).sort(), Object.keys(expected).sort());
  assert.equal(doctor.service, false);
  assert.equal(doctor.localOnly, true);
  assert.equal(doctor.externalExecution, false);
});
