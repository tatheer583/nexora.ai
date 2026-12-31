import type { LegacyPhoneNoteView } from './team';

export const phoneExportLimit = 128 * 1024;
export const phoneSizeHint = 'Choose a non-empty phone export up to 128 KiB.';

// Identical wire format for the CLI, paired web panel and Desktop. The engine
// validates each item again, including requests made without the UI.
export function parsePhoneExport(raw: string, fileName = ''): LegacyPhoneNoteView[] {
  if (typeof raw !== 'string' || !raw.trim() || new TextEncoder().encode(raw).length > phoneExportLimit) {
    throw Error(phoneSizeHint);
  }
  const text = raw.trimStart();
  if (/\.json$/i.test(fileName) || /^[\[{]/.test(text)) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw Error('Invalid JSON in phone export.'); }
    if (!Array.isArray(data) || !data.length || data.length > 100) {
      throw Error('Choose a JSON array of 1 to 100 phone notes.');
    }
    return data;
  }
  // The phone portal writes "# title\n\nbody". Trailing newlines are
  // significant for an empty body. It exports neither app nor task status.
  const header = /^# ([^\r\n]+)(?:\r?\n\r?\n|\r?\n?$)/.exec(text);
  const fallback = fileName.replace(/\.(md|txt)$/i, '').trim() || 'Imported phone note';
  const title = header?.[1].trim() || fallback;
  const notes = header ? text.slice(header[0].length).trim() : text.trim();
  return [{ title, notes, done: null, app: null }];
}
