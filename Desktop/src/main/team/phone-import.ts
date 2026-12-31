import { randomUUID } from 'node:crypto';
import type { Actor, LegacyPhoneNoteView, PhoneImportPreviewView } from '../../shared/team';
import { parsePhoneExport, phoneExportLimit, phoneSizeHint } from '../../shared/phoneNotes';
import { check, digest, hash, only, safeText } from './plan';
import type { TeamStore } from './store';

export type LegacyPhoneNote = LegacyPhoneNoteView;
export type PhoneConflictPolicy = 'skip' | 'rename';
export type PhoneNotesImportPreview = PhoneImportPreviewView;
const INJECTION_RE = /(?:ignore previous instructions|grant owner role|bypass approval|exfiltrate|reveal api key)/i;

export function parseLegacyPhoneNotesText(raw: string, fileName?: string): LegacyPhoneNote[] {
  return parsePhoneExport(raw, fileName).map(normalizePhoneNote);
}

function normalizePhoneNote(raw: unknown): LegacyPhoneNote {
  only(raw, ['title', 'notes', 'done', 'app']);
  const title = safeText(raw.title, 140, 'phone note title');
  check(!/[\r\n]/.test(title), 'Use one line for the phone note title.');
  check(typeof raw.notes === 'string' && raw.notes.length <= 16_000, 'Check phone note body.');
  const notes = raw.notes.trim() ? safeText(raw.notes, 16_000, 'phone note body') : title;
  const { app, done } = raw;
  check(app === null || app === 'ChatGPT' || app === 'Claude' || app === 'Gemini', 'Unsupported phone note app label.');
  check(done === null || typeof done === 'boolean', 'Check the phone note completion status.');
  check(!INJECTION_RE.test(title) && !INJECTION_RE.test(notes),
    'Phone note contains disallowed prompt-injection or privilege-escalation text.');
  return { title, notes, done, app };
}

function titleKey(title: string) {
  return title.trim().normalize('NFC').toLowerCase();
}

function copyTitle(title: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const suffix = ' (Phone #' + n + ')';
    const prefix = title.slice(0, 140 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
    const name = prefix + suffix;
    if (!taken.has(titleKey(name))) return name;
  }
}

export function previewPhoneNotesImport(
  s: TeamStore,
  rawItems: LegacyPhoneNote[],
  conflictPolicy: PhoneConflictPolicy = 'skip',
): PhoneNotesImportPreview {
  check(Array.isArray(rawItems) && rawItems.length > 0 && rawItems.length <= 100,
    'Supply 1 to 100 phone notes to preview.');
  check(conflictPolicy === 'skip' || conflictPolicy === 'rename', 'Choose skip or rename for duplicate phone notes.');
  const normalized = rawItems.map(normalizePhoneNote);
  check(Buffer.byteLength(JSON.stringify(rawItems)) <= phoneExportLimit, phoneSizeHint);
  const records = s.query('SELECT title, source_ref FROM knowledge_docs WHERE workspace_id=?', s.workspace);
  const hashes = new Set(records.map(row => /^phone-note:([a-f0-9]{64})(?::|$)/.exec(String(row.source_ref))?.[1]));
  const taken = new Set(records.map(row => titleKey(String(row.title))));
  // Do not take a later, distinct title for a generated copy.
  const reserved = new Set([...taken, ...normalized.map(note => titleKey(note.title))]);
  const items: PhoneNotesImportPreview['items'] = normalized.map((note, index) => {
    // Preserve the existing source reference format for already imported notes.
    const sha256 = hash(note.title.toLowerCase() + '\n' + note.notes);
    const duplicate = hashes.has(sha256) || taken.has(titleKey(note.title));
    const action = !duplicate ? 'import' : conflictPolicy === 'skip' ? 'skip' : 'rename_import';
    const finalTitle = action === 'rename_import' ? copyTitle(note.title, reserved) : note.title;
    if (action !== 'skip') {
      hashes.add(sha256);
      taken.add(titleKey(finalTitle));
      reserved.add(titleKey(finalTitle));
    }
    return { index, title:note.title, finalTitle, app:note.app, done:note.done, sha256, duplicate, action };
  });
  const duplicateCount = items.filter(item => item.duplicate).length;
  return {
    dryRun: true, total: items.length, newCount: items.length - duplicateCount, duplicateCount, items,
    warnings: ['Notes are saved as untrusted references. Importing does not send messages or run models.'],
    importDigest: digest(['phone-import-v2', s.workspace, conflictPolicy, normalized, items]),
  };
}

export function applyPhoneNotesImport(
  s: TeamStore,
  actor: Actor,
  rawItems: LegacyPhoneNote[],
  conflictPolicy: PhoneConflictPolicy,
  expectedDigest: string,
): { imported: number; skipped: number; docIds: string[] } {
  check(actor.role === 'owner', 'Only a workspace owner can import legacy phone notes.');
  const preview = previewPhoneNotesImport(s, rawItems, conflictPolicy);
  check(preview.importDigest === expectedDigest, 'Phone-notes import preview changed. Preview again before confirming.');

  const normalized = rawItems.map(normalizePhoneNote);
  const nowIso = new Date(s.clock()).toISOString();
  const docIds: string[] = [];
  let imported = 0;
  let skipped = 0;

  for (let i = 0; i < normalized.length; i++) {
    const note = normalized[i];
    const plan = preview.items[i];
    if (plan.action === 'skip') {
      skipped++;
      continue;
    }
    const id = `k_phone_${randomUUID().slice(0, 12)}`;
    const content = [
      'Imported phone note',
      ...(note.app ? ['App: ' + note.app] : []),
      ...(note.done === null ? [] : [note.done ? 'Status: done' : 'Status: open']),
      '',
      note.notes,
    ].join('\n');
    const sourceRef = plan.action === 'rename_import'
      ? `phone-note:${plan.sha256}:copy-${id.slice(-6)}`
      : `phone-note:${plan.sha256}`;
    s.run(
      `INSERT INTO knowledge_docs(id, workspace_id, scope, title, source_ref, content, trusted, revoked, created_at)
       VALUES(?, ?, 'imported_source', ?, ?, ?, 0, 0, ?)`,
      id,
      s.workspace,
      plan.finalTitle,
      sourceRef,
      content,
      nowIso,
    );
    docIds.push(id);
    imported++;
  }

  s.event(actor.id, 'phone_notes_imported', `Imported ${imported} legacy phone note(s), skipped ${skipped} duplicate(s).`);
  return { imported, skipped, docIds };
}
