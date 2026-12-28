type TaskText = { title: string; notes: string };

export function taskMarkdown({ title, notes }: TaskText) {
  return '# ' + title.trim() + '\n\n' + notes;
}

// Only promote the heading in an empty draft. A plain document or an import
// into existing notes should keep every line, including its first heading.
export function mergeTaskFile(draft: TaskText, name: string, contents: string): TaskText {
  if (!draft.title.trim() && !draft.notes && /^nexora-task(?: ?\(\d+\))?\.md$/i.test(name)) {
    const header = /^# ([^\r\n]{1,140})\r?\n\r?\n/.exec(contents);
    if (header?.[1].trim()) {
      return { title: header[1].trim(), notes: contents.slice(header[0].length) };
    }
  }
  return {
    title: draft.title.trim() ? draft.title : name.slice(0, 140).replace(/[\uD800-\uDBFF]$/, ''),
    notes: [draft.notes, contents].filter(Boolean).join('\n\n'),
  };
}
