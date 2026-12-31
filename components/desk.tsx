'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Archive, CheckCircle2, Pin, Trash2 } from 'lucide-react';
import { ago, PULLS_ID, type Scrap } from '@/lib/desk';
import { getTool } from '@/lib/tools-registry';
import { DayBand } from './day-band';
import { ScrapContent, scrapTitle } from './desk-scrap';

type Task = { id: string; text: string; priority?: 'p0' | 'p1' | 'p2'; imageUrl?: string; sourceUrl?: string };
type Props = {
  tasks: Task[];
  recent: Scrap[];
  now: number;
  searching: boolean;
  composer: ReactNode;
  search: ReactNode;
  undo: ReactNode;
  note: (scrap: Scrap) => string | undefined;
  pulls: ReactNode;
  counts: Record<'archive' | 'completed' | 'trash', number>;
  register: (id: string, element: HTMLElement | null) => void;
  complete: (id: string) => void;
  cycle: (id: string) => void;
  archive: (id: string) => void;
  remove: (id: string) => void;
  edit: (id: string) => void;
  open: (scrap: Scrap, from?: Element | null) => void;
  clear: (scrap: Scrap) => void;
  pin: (scrap: Scrap) => void;
  drawer: (view: 'archive' | 'completed' | 'trash') => void;
};

const level = (task: Task) => task.priority ?? 'p2';

export function Desk(props: Props) {
  const { tasks, recent, now, searching, composer, search, undo, pulls, counts, note, register, open, clear, pin, drawer } = props;
  const today = tasks.filter(task => level(task) === 'p0');
  // Next first, then later. Newest first within each.
  const rest = [...tasks.filter(task => level(task) === 'p1'), ...tasks.filter(task => level(task) === 'p2')];
  const date = new Date(now);
  return <div className="desk">
    <DayBand now={now} />
    <header>
      <h1>{date.toLocaleDateString('en', { weekday: 'long' })}<span>{date.toLocaleDateString('en', { day: 'numeric', month: 'long' })}</span></h1>
      {search}
    </header>
    <div className="desk-columns">
      <section className="desk-today" aria-labelledby="desk-today" data-empty={!today.length || undefined}>
        <h2 id="desk-today">Today</h2>
        {today.length ? <ul>{today.map(task => <TaskRow key={task.id} task={task} {...props} />)}</ul>
          : <p>{searching ? 'Nothing for today matches.' : 'Nothing picked yet. Set a task to P0 and it goes here.'}</p>}
      </section>
      <UnixClock />
      <section aria-label="Tasks" className="desk-tasks">
        {composer}
        {rest.length > 0 && <ul>{rest.map(task => <TaskRow key={task.id} task={task} {...props} />)}</ul>}
        <footer>
          <button onClick={() => drawer('completed')} aria-label="Open completed items"><CheckCircle2 size={15} />Completed <span>{counts.completed}</span></button>
          <button onClick={() => drawer('archive')} aria-label="Open archived items"><Archive size={15} />Archive <span>{counts.archive}</span></button>
          <button onClick={() => drawer('trash')} aria-label="Open Trash"><Trash2 size={15} />Trash <span>{counts.trash}</span></button>
        </footer>
      </section>
      <section aria-labelledby="desk-recent" className="desk-recent">
        <h2 id="desk-recent">Recent work {undo}</h2>
        {!recent.length && <p>{searching ? 'No recent work matches.' : 'Paste anything on this page. It opens in the right tool and stays here for a week.'}</p>}
        {recent.map(scrap => <article key={scrap.id} data-work={scrap.id} data-group={scrap.tool === 'github' ? undefined : getTool(scrap.tool)?.category}>
          <button ref={element => register(scrap.id, element)} onClick={event => open(scrap, event.currentTarget.parentElement)} aria-label={`Open ${scrapTitle(scrap)}`} />
          <h3>{scrapTitle(scrap)}<small title={scrap.unsaved === 'secret' ? 'This looks like it holds a password or token, so Mono forgets it when you reload.' : scrap.unsaved ? 'This browser’s storage is full or switched off, so this is gone when you reload.' : undefined}>{note(scrap) ?? (scrap.unsaved ? 'Not saved' : ago(scrap.usedAt, now))}</small></h3>
          {scrap.id === PULLS_ID ? pulls : <ScrapContent scrap={scrap} />}
          <span className="desk-actions">
            {!scrap.unsaved && scrap.id !== PULLS_ID && <button aria-pressed={Boolean(scrap.pinned)} aria-label={`${scrap.pinned ? 'Unpin' : 'Pin'} ${scrapTitle(scrap)}`} title={scrap.pinned ? 'Unpin' : 'Pin to keep. The rest clears after a week.'} onClick={() => pin(scrap)}><Pin size={15} fill={scrap.pinned ? 'currentColor' : 'none'} /></button>}
            <button aria-label={`Remove ${scrapTitle(scrap)}`} title="Remove" onClick={() => clear(scrap)}><Trash2 size={15} /></button>
          </span>
        </article>)}
      </section>
    </div>
  </div>;
}

function TaskRow({ task, register, complete, cycle, archive, remove, edit }: { task: Task } & Props) {
  const [title, ...detail] = task.text.split('\n');
  const about = detail.join(' ').trim();
  return <li>
    <button className="desk-check" data-level={level(task)} aria-label={`Complete ${title}`} title="Complete" onClick={() => complete(task.id)} />
    <button ref={element => register(task.id, element)} className="desk-title" title="Edit task" onClick={() => edit(task.id)}>
      {task.imageUrl && <img src={task.imageUrl} alt="" />}{title}{about && <small>{about}</small>}
    </button>
    <span className="desk-actions">
      {task.sourceUrl && <a href={task.sourceUrl} target="_blank" rel="noreferrer">GitHub</a>}
      <button aria-label={`Change priority of ${title}, currently ${level(task).toUpperCase()}`} title="Change priority. P0 is Today." onClick={() => cycle(task.id)}>{level(task).toUpperCase()}</button>
      <button aria-label={`Archive ${title}`} title="Archive" onClick={() => archive(task.id)}><Archive size={15} /></button>
      <button aria-label={`Delete ${title}`} title="Move to Trash" onClick={() => remove(task.id)}><Trash2 size={15} /></button>
    </span>
  </li>;
}

/** The time, with the Unix seconds a click away. */
function UnixClock() {
  const [now, setNow] = useState<number>();
  const [copied, setCopied] = useState('');
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(''), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return <button className="desk-clock" title="Copy Unix time" onClick={async () => {
    try { await navigator.clipboard.writeText(String(Math.floor(Date.now() / 1000))); setCopied('Copied'); }
    catch { setCopied('Couldn’t copy'); }
  }}>
    <strong>{now && new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</strong>
    <span><span className="sr-only">Unix time </span>{now && Math.floor(now / 1000)}</span><em role="status">{copied}</em>
  </button>;
}
