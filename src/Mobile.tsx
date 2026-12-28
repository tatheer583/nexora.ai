import { useEffect, useRef, useState } from 'react';
import './mobile.css';
import { decodeTaskFile, mergeTaskFile, taskMarkdown } from './taskFiles';
import {
  ArrowLeft, ArrowUpRight, Check, ChevronRight, Circle, Copy, Download,
  FileUp, ListChecks, Plus, Smartphone, Trash2,
} from 'lucide-react';

const apps = {
  ChatGPT: 'https://chatgpt.com/',
  Claude: 'https://claude.ai/new',
  Gemini: 'https://gemini.google.com/app',
};
type Task = { title: string; notes: string; done: boolean; app: keyof typeof apps };
const key = 'nexora:mobile:v1';
const blank: Task = { title: '', notes: '', done: false, app: 'ChatGPT' };
const filters = ['All', 'Open', 'Done'] as const;

function read(): Task[] {
  const items: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (!Array.isArray(items) || !items.every(t => t && typeof t.title === 'string'
    && typeof t.notes === 'string' && typeof t.done === 'boolean'
    && typeof t.app === 'string' && Object.hasOwn(apps, t.app))) {
    throw new Error('Invalid task data');
  }
  return items;
}

function loadTasks() {
  try { return read(); } catch { return null; }
}

export default function Mobile() {
  const [tasks, setTasks] = useState(loadTasks);
  const [index, setIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState(blank);
  const [status, notify] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const [importing, setImporting] = useState(false);
  const session = useRef(0);
  const copyRequest = useRef(0);
  const focusReturn = useRef<HTMLButtonElement | null>(null);
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<number | null>(null);

  useEffect(() => {
    if (index !== null) {
      editorTitle.current?.focus({ preventScroll: true });
    } else if (returnTo.current !== null) {
      const row = document.getElementById('task-row-' + returnTo.current);
      (row ?? focusReturn.current)?.focus();
      returnTo.current = null;
    }
  }, [index]);
  const dirty = index !== null && JSON.stringify(tasks?.[index] ?? blank) !== JSON.stringify(draft);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    // Storage events originate in other tabs. Never reset an open editor, even
    // while it still looks clean: the file picker may be reading a document.
    function refresh(event: StorageEvent) {
      if (event.key !== null && event.key !== key) return;
      if (index !== null) {
        notify('Tasks changed in another tab. Your draft is still here. Export it before leaving.');
        return;
      }
      setTasks(loadTasks());
      notify('Task list refreshed from another tab.');
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [index]);

  if (!tasks) {
    return (
      <main className="phone-workspace">
        <h1>Tasks unavailable</h1>
        <p role="alert">This browser couldn’t read your tasks. Existing data was left untouched. Check site storage and try again.</p>
        <button className="phone-button" onClick={() => setTasks(loadTasks())}>Try again</button>
        <a href="./" className="phone-back"><ArrowLeft size={16} /> Return to Nexora</a>
      </main>
    );
  }

  const count = tasks.filter(task => task.done).length;
  const visible = tasks.map((task, i) => ({ task, i }))
    .filter(({ task }) => filter === 'All' || task.done === (filter === 'Done'));
  function exportTask() {
    // Keep the draft out of link URLs and avoid encoding the notes on every keystroke.
    const blob = new Blob([taskMarkdown(draft)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nexora-task.md';
    try {
      link.click();
    } finally {
      // Let the browser claim the download before revoking its object URL.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
  }

  function edit(i: number, task: Task) {
    session.current++;
    setDraft(task);
    setIndex(i);
    notify('');
    window.scrollTo(0, 0);
  }

  function closeEditor() {
    session.current++;
    setImporting(false);
    returnTo.current = index;
    setIndex(null);
    setDraft(blank);
    notify('');
  }

  function change(update: Partial<Task>) {
    copyRequest.current++;
    setDraft(old => ({ ...old, ...update }));
    notify('');
  }

  async function importNotes(file: File) {
    copyRequest.current++;
    if (file.size > 65536 || !/\.(md|txt)$/i.test(file.name)) {
      notify('Choose a Markdown or text file up to 64 KB.');
      return;
    }
    const editor = session.current;
    setImporting(true);
    notify('Reading file…');
    try {
      const notes = decodeTaskFile(await file.arrayBuffer());
      // A new draft can reuse the same index after Back or Delete.
      if (editor !== session.current) return;
      setDraft(old => ({ ...old, ...mergeTaskFile(old, file.name, notes) }));
      notify('Imported. Review before saving.');
    } catch {
      if (editor === session.current) notify('Could not read this file. Choose a UTF-8 text or Markdown file.');
    } finally {
      if (editor === session.current) setImporting(false);
    }
  }

  async function copyBrief() {
    const editor = session.current;
    const request = ++copyRequest.current;
    const current = () => editor === session.current && copyRequest.current === request;
    notify('Copying brief…');
    try {
      await navigator.clipboard.writeText('Use only the supplied evidence. Flag unknowns and do not invent details.\n' + taskMarkdown(draft));
      if (current()) notify('Brief copied.');
    } catch {
      if (current()) notify('Clipboard unavailable. Use Export instead.');
    }
  }

  function save(next: Task[], confirmation: string) {
    try {
      if (JSON.stringify(read()) !== JSON.stringify(tasks)) {
        notify('Tasks changed in another tab. Copy or export your edits before refreshing.');
        return;
      }
      localStorage.setItem(key, JSON.stringify(next));
      setTasks(next);
      if (index !== null) {
        setFilter('All');
        closeEditor();
      }
      notify(confirmation);
    } catch {
      notify('Could not save. Check storage space or export your notes.');
    }
  }

  const isNew = index === tasks.length;
  return (
    <main className="phone-workspace">
      <header className="phone-header">
        <span className="wordmark-tile" aria-hidden="true">N</span>
        <strong>Nexora AI</strong>
        <span><Smartphone size={15} /> Browser only</span>
      </header>
      {index === null ? (
        <>
          <div className="phone-actions">
            <h1>My tasks</h1>
            <button className="phone-button primary" ref={focusReturn} onClick={() => edit(tasks.length, blank)}>
              <Plus size={18} /> New task
            </button>
          </div>
          {tasks.length > 0 ? (
            <>
              <section className="phone-progress" aria-label="Task progress">
                <div>
                  <strong>{count} of {tasks.length} complete</strong>
                  <span>{tasks.length - count} open</span>
                </div>
                <progress aria-label="Completed tasks" max={tasks.length} value={count} />
              </section>
              <div className="task-filters" role="group" aria-label="Filter tasks">
                {filters.map(name => (
                  <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>
                ))}
              </div>
              {visible.map(({ task, i }) => (
                <article key={i} className="phone-row">
                  <button aria-label={(task.done ? 'Reopen ' : 'Complete ') + task.title}
                    onClick={() => save(tasks.map((t, j) => i === j ? { ...t, done: !t.done } : t),
                      task.done ? 'Task reopened.' : 'Task completed.')}>
                    {task.done ? <Check className="text-emerald-400" /> : <Circle size={21} />}
                  </button>
                  <button id={'task-row-' + i} className="phone-title" onClick={() => edit(i, task)}>
                    <span>
                      <strong className={task.done ? 'line-through text-zinc-400' : ''}>{task.title}</strong>
                      <small>{task.done ? 'Done' : 'Open'} · {task.app}</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                </article>
              ))}
              {visible.length === 0 && (
                <p className="phone-note">{filter === 'Open' ? 'All caught up. No open tasks.' : 'No completed tasks yet.'}</p>
              )}
            </>
          ) : (
            <section className="phone-empty">
              <ListChecks size={34} strokeWidth={1.6} />
              <h2>Start with one task</h2>
              <p>Add a title and your notes, or import a Markdown file from Desktop. Then save the task here.</p>
              <span className="sr-only">0 of 0 complete</span>
            </section>
          )}
          <p className="phone-note">Tasks stay in this browser and don’t sync with Desktop. Export a copy before clearing site data. Keep private client files and secrets out.</p>
          <a href="./#downloads" className="phone-back"><ArrowLeft size={16} /> Downloads</a>
        </>
      ) : (
        <>
          <div className="phone-actions sticky-edit">
            <button className="phone-back" onClick={() => {
              if (!dirty || confirm('Discard unsaved edits?')) {
                closeEditor();
                setTasks(loadTasks());
              }
            }}><ArrowLeft size={17} /> Back</button>
            <button className="phone-button primary" disabled={importing || !draft.title.trim()} onClick={() => {
              const next = tasks.slice();
              next[index] = { ...draft, title: draft.title.trim() };
              save(next, 'Saved in this browser.');
            }}><Check size={17} /> Save task</button>
          </div>
          <h1 tabIndex={-1} ref={editorTitle}>{isNew ? 'New task' : 'Edit task'}</h1>
          <label className="phone-field">Task
            <input maxLength={140} value={draft.title} placeholder="e.g. Review a project brief" onChange={e => change({ title: e.target.value })} />
          </label>
          <label className="phone-field">Notes and evidence
            <textarea rows={5} placeholder="Add context, decisions or source links…" value={draft.notes} onChange={e => change({ notes: e.target.value })} />
          </label>
          <div className="phone-tools">
            <label className="phone-button relative">
              <FileUp size={17} /> Import
              <input className="absolute inset-0 w-full opacity-0" type="file" accept=".md,.txt" disabled={importing} onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importNotes(file);
              }} />
            </label>
            <button className="phone-button" disabled={importing || !(draft.title.trim() || draft.notes)}
              onClick={exportTask}><Download size={17} /> Export</button>
          </div>
          <p className="phone-hint">Import .md or .txt up to 64 KB. Export saves a Markdown copy.</p>
          <section className="phone-handoff">
            <label className="phone-field">AI app
              <select value={draft.app} onChange={e => change({ app: e.target.value as Task['app'] })}>
                {Object.keys(apps).map(app => <option key={app}>{app}</option>)}
              </select>
            </label>
            <p className="phone-note">Copy a brief, open the app and paste it yourself. Nothing is sent automatically. Check replies against your sources.</p>
            <div className="phone-tools">
              <button disabled={!draft.title.trim() || importing} className="phone-button" onClick={() => void copyBrief()}>
                <Copy size={16} /> Copy brief
              </button>
              <a href={apps[draft.app]} target="_blank" rel="noopener noreferrer" className="phone-button">
                Open {draft.app}<ArrowUpRight size={16} />
              </a>
            </div>
          </section>
          {tasks[index] && (
            <button className="phone-back text-rose-300" onClick={() => {
              if (confirm('Delete this task?')) save(tasks.filter((_, i) => i !== index), 'Task deleted.');
            }}>
              <Trash2 size={16} /> Delete task
            </button>
          )}
        </>
      )}
      <p role="status" className="phone-status">{status}</p>
    </main>
  );
}
