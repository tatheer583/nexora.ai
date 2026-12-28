import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTaskFile, mergeTaskFile, taskMarkdown } from '../src/taskFiles.ts';

const blank = { title: '', notes: '' };

test('text imports respect UTF-8, including BOMs and different scripts, and reject binary data', () => {
  const bytes = new TextEncoder().encode('\uFEFFسلام\nこんにちは\t✓');
  assert.equal(decodeTaskFile(bytes.buffer), 'سلام\nこんにちは\t✓');
  assert.throws(() => decodeTaskFile(Uint8Array.of(65, 0, 66).buffer));
  assert.throws(() => decodeTaskFile(Uint8Array.of(0xc0, 0x80).buffer));
});

test('an exported task can be opened again without duplicating the heading', () => {
  for (const notes of ['', '\n\nKeep the spacing\n', '## Decisions\n\n- Sample 🧭']) {
    const original = { title: 'Check the report 📂', notes };
    for (const name of ['nexora-task.md', 'nexora-task (12).md']) {
      assert.deepEqual(mergeTaskFile(blank, name, taskMarkdown(original)), original);
    }
  }
  assert.deepEqual(mergeTaskFile(blank, 'nexora-task.md', '# Title\r\n\r\nLine'), { title: 'Title', notes: 'Line' });
});

test('a file import preserves ordinary headings and does not overwrite an existing task', () => {
  const text = '# Context\n\nSome notes';
  assert.deepEqual(mergeTaskFile(blank, 'report.md', text), { title: 'report.md', notes: text });
  const draft = { title: 'My task', notes: 'First' };
  assert.deepEqual(mergeTaskFile(draft, 'nexora-task.md', text), { title: 'My task', notes: 'First\n\n' + text });
  const title = mergeTaskFile(blank, 'a'.repeat(139) + '🌳.txt', text).title;
  assert.equal(title, 'a'.repeat(139));
});
