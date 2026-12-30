import { randomUUID } from 'node:crypto';
import type { Actor } from '../../shared/team';
import { sanitizeSecretStrings } from '../secrets';
import { check, digest, hash, only, safeText } from './plan';
import type { TeamStore } from './store';

/**
 * Explicit opt-in import path for legacy browser-only phone notes (`nexora:mobile:v1` JSON
 * or exported `nexora-task.md` Markdown files from the GitHub Pages portal).
 * - Never auto-reads or auto-uploads old browser storage.
 * - Previews every note with SHA-256 duplicate detection before writing anything.
 * - Blocks secret-like strings and prompt-injection directives.
 * - Imports into scoped workspace `knowledge_docs` (`owner_fact`) inside one SQLite transaction.
 */
export type PhoneNoteApp = 'ChatGPT' | 'Claude' | 'Gemini';
export type PhoneConflictPolicy = 'skip' | 'rename';

export interface LegacyPhoneNote {
  title: string;
  notes: string;
  done: boolean;
  app: PhoneNoteApp;
}

export interface PhoneNotePreviewItem {
  index: number;
  title: string;
  finalTitle: string;
  app: PhoneNoteApp;
  done: boolean;
  sha256: string;
  duplicate: boolean;
  action: 'import' | 'skip' | 'rename_import';
}

export interface PhoneNotesImportPreview {
  dryRun: true;
  total: number;
  newCount: number;
  duplicateCount: number;
  items: PhoneNotePreviewItem[];
  warnings: string[];
  importDigest: string;
}

const VALID_APPS = new Set<string>(['ChatGPT', 'Claude', 'Gemini']);
const INJECTION_RE = /(?:ignore previous instructions|grant owner role|bypass approval|exfiltrate|reveal api key)/i;

/**
 * Parses either a `nexora:mobile:v1` JSON array or an exported `# Title\n\nBody` Markdown note.
 */
export function parseLegacyPhoneNotesText(rawText: string, fileName = 'phone-notes.md'): LegacyPhoneNote[] {
  check(typeof rawText === 'string' && rawText.trim().length > 0 && rawText.length <= 131_072,
    'Provide a non-empty JSON or Markdown phone-notes export up to 128 KB.');
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON in phone-notes import.');
    }
    check(Array.isArray(parsed) && parsed.length > 0 && parsed.length <= 100,
      'Supply between 1 and 100 phone notes per import.');
    return parsed.map((item) => normalizePhoneNote(item));
  }
  // Markdown task file format from src/taskFiles.ts (`# Title\n\nNotes`)
  const header = /^# ([^\r\n]{1,140})\r?\n\r?\n/.exec(trimmed);
  const title = header?.[1]?.trim() || fileName.replace(/\.(md|txt)$/i, '').slice(0, 120) || 'Imported phone note';
  const notes = header ? trimmed.slice(header[0].length).trim() : trimmed;
  return [normalizePhoneNote({ title, notes: notes || title, done: false, app: 'Gemini' })];
}

function normalizePhoneNote(raw: unknown): LegacyPhoneNote {
  only(raw, ['title', 'notes', 'done', 'app']);
  const title = safeText(raw.title, 140, 'phone note title');
  const notes = typeof raw.notes === 'string' && raw.notes.trim()
    ? safeText(raw.notes, 16_000, 'phone note body')
    : title;
  check(typeof raw.done === 'boolean', 'Expected boolean done status on phone note.');
  const app = String(raw.app ?? 'ChatGPT');
  check(VALID_APPS.has(app), 'Unsupported phone note app label.');
  check(!INJECTION_RE.test(title) && !INJECTION_RE.test(notes),
    'Phone note contains disallowed prompt-injection or privilege-escalation text.');
  check(sanitizeSecretStrings(title) === title && sanitizeSecretStrings(notes) === notes,
    'Remove credentials or secrets from phone notes before importing.');
  return { title, notes, done: raw.done, app: app as PhoneNoteApp };
}

function noteHash(note: LegacyPhoneNote): string {
  return hash(`${note.title.toLowerCase()}\n${note.notes}`);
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
  const existingRefs = new Set(
    s
      .query("SELECT source_ref FROM knowledge_docs WHERE workspace_id=? AND source_ref LIKE 'phone-note:%'", s.workspace)
      .map((r) => String(r.source_ref)),
  );
  const existingTitles = new Set(
    s
      .query('SELECT title FROM knowledge_docs WHERE workspace_id=?', s.workspace)
      .map((r) => String(r.title).toLowerCase()),
  );

  const seenInBatch = new Set<string>();
  const items: PhoneNotePreviewItem[] = [];
  let newCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < normalized.length; i++) {
    const note = normalized[i];
    const sha256 = noteHash(note);
    const ref = `phone-note:${sha256}`;
    const duplicate = existingRefs.has(ref) || seenInBatch.has(sha256) || existingTitles.has(note.title.toLowerCase());
    seenInBatch.add(sha256);

    if (duplicate) {
      duplicateCount++;
      if (conflictPolicy === 'skip') {
        items.push({ index: i, title: note.title, finalTitle: note.title, app: note.app, done: note.done, sha256, duplicate: true, action: 'skip' });
      } else {
        const finalTitle = `${note.title} (Phone #${i + 1})`.slice(0, 140);
        items.push({ index: i, title: note.title, finalTitle, app: note.app, done: note.done, sha256, duplicate: true, action: 'rename_import' });
      }
    } else {
      newCount++;
      items.push({ index: i, title: note.title, finalTitle: note.title, app: note.app, done: note.done, sha256, duplicate: false, action: 'import' });
    }
  }

  const warnings = [
    'Old browser phone notes are never uploaded automatically. Only explicitly confirmed items are saved to this local workspace.',
    'Imported notes are saved as owner_fact documents and never trigger automatic external sends or model runs.',
  ];
  const importDigest = digest(['phone-import-v1', s.workspace, conflictPolicy, items.map((x) => [x.sha256, x.action, x.finalTitle])]);
  return {
    dryRun: true,
    total: items.length,
    newCount,
    duplicateCount,
    items,
    warnings,
    importDigest,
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
      `Imported legacy phone note (app: ${note.app}, status: ${note.done ? 'done' : 'open'})`,
      '',
      note.notes,
    ].join('\n');
    const sourceRef = plan.action === 'rename_import'
      ? `phone-note:${plan.sha256}:copy-${id.slice(-6)}`
      : `phone-note:${plan.sha256}`;
    s.run(
      `INSERT INTO knowledge_docs(id, workspace_id, scope, title, source_ref, content, trusted, revoked, created_at)
       VALUES(?, ?, 'owner_fact', ?, ?, ?, 1, 0, ?)`,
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
