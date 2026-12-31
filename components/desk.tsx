'use client';

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Archive, CheckCircle2, Pin, Trash2 } from 'lucide-react';
import { ago, PULLS_ID, type Scrap } from '@/lib/desk';
import { getTool } from '@/lib/tools-registry';
import { DayBand } from './day-band';
import { ScrapContent, scrapTitle } from './desk-scrap';
import { play, useFlip } from './motion';
import { clearTickets, comeBack, deliver, fold, pickUp, shred, stamp, type Ticket } from './tickets';

type Task = { id: string; text: string; priority?: 'p0' | 'p1' | 'p2'; imageUrl?: string; sourceUrl?: string; createdAt: number };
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
  restore: (ids: string[]) => void;
  edit: (id: string) => void;
  open: (scrap: Scrap, from?: Element | null) => void;
  clear: (scrap: Scrap) => void;
  pin: (scrap: Scrap) => void;
  drawer: (view: 'archive' | 'completed' | 'trash') => void;
};

const level = (task: Task) => task.priority ?? 'p2';
const COLOURS = { p0: 'var(--today)', p1: 'var(--next)', p2: 'var(--later)' };
const slipOf = (task: Task) => { const [title, ...about] = task.text.split('\n'); return { title, about: about.join(' ').trim(), colour: COLOURS[level(task)] }; };
type Tray = 'completed' | 'archive' | 'trash';

export function Desk(props: Props) {
  const { tasks, recent, now, searching, composer, search, undo, pulls, counts, note, register, open, clear, pin, drawer, restore } = props;
  const today = tasks.filter(task => level(task) === 'p0');
  // Next first, then later. Newest first within each.
  const rest = [...tasks.filter(task => level(task) === 'p1'), ...tasks.filter(task => level(task) === 'p2')];
  const date = new Date(now);
  const page = useRef<HTMLDivElement>(null), columns = useRef<HTMLDivElement>(null);
  const counter = (tray: Tray) => page.current?.querySelector(`[data-tray=${tray}]`) ?? null;

  // Tickets in the hand, waiting for the page to show where they now belong.
  const held = useRef(new Map<string, Ticket>());
  const leaving = useRef(new Map<string, Ticket>());
  const known = useRef<Map<string, Task>>(undefined);
  const [last, setLast] = useState<{ ids: string[]; tray: Tray }>();
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(undefined), 7000);
    return () => clearTimeout(timer);
  }, [last]);
  const came = useRef<Tray>('trash');
  useFlip(columns, `${searching} ${[...today, ...rest].map(task => task.id)} ${recent.map(scrap => scrap.id)}`);
  useLayoutEffect(() => {
    const before = known.current, current = new Map(tasks.map(task => [task.id, task]));
    known.current = searching ? before : current;
    if (!before || searching) return;
    const fresh = tasks.filter(task => !before.has(task.id));
    for (const task of tasks) {
      const row = columns.current?.querySelector<HTMLElement>(`[data-flip="${task.id}"]`);
      if (!row) continue;
      const ticket = held.current.get(task.id) ?? (fresh.length < 5 && fresh.includes(task)
        // A task just written leaves the text box. Anything older is coming back.
        ? Date.now() - task.createdAt < 1500 ? pickUp(page.current?.querySelector('#capture-draft'), slipOf(task)) : comeBack(counter(came.current), slipOf(task)) : undefined);
      held.current.delete(task.id);
      if (ticket) void deliver(ticket, row, COLOURS[level(task)]);
    }
  });
  const cards = useRef<Set<string>>(undefined);
  useLayoutEffect(() => {
    const before = cards.current;
    if (searching) return;
    cards.current = new Set(recent.map(scrap => scrap.id));
    for (const scrap of recent) if (before && !before.has(scrap.id)) play(columns.current?.querySelector(`[data-work="${scrap.id}"]`), { transform: ['translateY(-34px) rotate(-2.5deg)', 'none'], opacity: [0, 1] }, { duration: 420 });
  });
  useEffect(() => () => clearTickets(), []);

  const lift = (task: Task) => pickUp(columns.current?.querySelector(`[data-flip="${task.id}"]`), slipOf(task));
  // The keyboard carries on from the next row.
  const next = (event: MouseEvent, row: Element | null) => {
    if (event.detail) return;
    const name = (event.currentTarget as HTMLElement).dataset.act, near = row?.nextElementSibling ?? row?.previousElementSibling;
    requestAnimationFrame(() => (near?.querySelector<HTMLElement>(`[data-act=${name}]`) ?? page.current?.querySelector<HTMLElement>('#capture-draft'))?.focus());
  };
  const away = (tray: Tray, act: (id: string) => void) => (task: Task, event: MouseEvent) => {
    const ticket = lift(task);
    next(event, event.currentTarget.closest('li'));
    act(task.id);
    came.current = tray;
    // Several in a row can be taken back together.
    setLast(previous => ({ ids: previous?.tray === tray ? [...previous.ids, task.id] : [task.id], tray }));
    if (!ticket) return;
    leaving.current.set(task.id, ticket);
    const trip = tray === 'trash' ? shred(ticket, page.current!.querySelector('.desk-tray'), counter('trash'), counter('trash')) : (tray === 'completed' ? stamp : fold)(ticket, counter(tray));
    void trip.finally(() => { if (leaving.current.get(task.id) === ticket) leaving.current.delete(task.id); });
  };
  const moves = {
    complete: away('completed', props.complete), archive: away('archive', props.archive), remove: away('trash', props.remove),
    cycle: (task: Task, event: MouseEvent) => {
      // Search results stay where they are.
      const ticket = searching ? undefined : lift(task);
      held.current.get(task.id)?.remove();
      if (ticket) held.current.set(task.id, ticket);
      props.cycle(task.id);
      if (!event.detail) requestAnimationFrame(() => columns.current?.querySelector<HTMLElement>(`[data-flip="${task.id}"] [data-act=cycle]`)?.focus());
    },
  };
  const rows = (list: Task[]) => <ul>{list.map(task => <TaskRow key={task.id} task={task} {...moves} register={register} edit={props.edit} />)}</ul>;

  return <div className="desk" ref={page}>
    <DayBand now={now} />
    <header>
      <h1>{date.toLocaleDateString('en', { weekday: 'long' })}<span>{date.toLocaleDateString('en', { day: 'numeric', month: 'long' })}</span></h1>
      {search}
    </header>
    <div className="desk-columns" ref={columns}>
      <section className="desk-today" aria-labelledby="desk-today">
        <h2 id="desk-today">Today</h2>
        {today.length ? rows(today) : <p>{searching ? 'Nothing for today matches.' : 'Nothing picked yet. Set a task to P0 and it goes here.'}</p>}
      </section>
      <UnixClock />
      <section aria-label="Tasks" className="desk-tasks">
        {composer}
        {rest.length > 0 && rows(rest)}
      </section>
      <section aria-labelledby="desk-recent" className="desk-recent">
        <h2 id="desk-recent">Recent work {undo}</h2>
        {!recent.length && <p>{searching ? 'No recent work matches.' : 'Paste anything on this page. It opens in the right tool and stays here for a week.'}</p>}
        {recent.map(scrap => { const group = scrap.tool === 'github' ? undefined : getTool(scrap.tool)?.category; return <article key={scrap.id} data-flip={scrap.id} data-work={scrap.id} data-group={group}>
          <button ref={element => register(scrap.id, element)} onClick={event => open(scrap, event.currentTarget.parentElement)} aria-label={`Open ${scrapTitle(scrap)}`} />
          <h3>{scrapTitle(scrap)}<small title={scrap.unsaved === 'secret' ? 'This looks like it holds a password or token, so Mono forgets it when you reload.' : scrap.unsaved ? 'This browser’s storage is full or switched off, so this is gone when you reload.' : undefined}>{note(scrap) ?? (scrap.unsaved ? 'Not saved' : ago(scrap.usedAt, now))}</small></h3>
          {scrap.id === PULLS_ID ? pulls : <ScrapContent scrap={scrap} />}
          <span className="desk-actions">
            {!scrap.unsaved && scrap.id !== PULLS_ID && <button aria-pressed={Boolean(scrap.pinned)} aria-label={`${scrap.pinned ? 'Unpin' : 'Pin'} ${scrapTitle(scrap)}`} title={scrap.pinned ? 'Unpin' : 'Pin to keep. The rest clears after a week.'} onClick={() => pin(scrap)}><Pin size={15} fill={scrap.pinned ? 'currentColor' : 'none'} /></button>}
            <button data-act="clear" aria-label={`Remove ${scrapTitle(scrap)}`} title="Remove" onClick={event => {
              const card = event.currentTarget.closest('article'), ticket = pickUp(card, { title: scrapTitle(scrap), about: scrap.text.slice(0, 160), colour: group ? `var(--${group})` : 'var(--secondary)' });
              next(event, card);
              clear(scrap);
              // Recent work has no Trash. This one really is gone, apart from Undo.
              if (ticket) void shred(ticket, page.current!.querySelector('.desk-tray'), page.current!.querySelector('.desk-recent'));
            }}><Trash2 size={15} /></button>
          </span>
        </article>; })}
      </section>
    </div>
    <footer className="desk-tray">
      <button data-tray="completed" onClick={() => { came.current = 'completed'; drawer('completed'); }} aria-label="Open completed items"><CheckCircle2 size={16} />Completed <span>{counts.completed}</span></button>
      <button data-tray="archive" onClick={() => { came.current = 'archive'; drawer('archive'); }} aria-label="Open archived items"><Archive size={16} />Archive <span>{counts.archive}</span></button>
      <button data-tray="trash" onClick={() => { came.current = 'trash'; drawer('trash'); }} aria-label="Open Trash"><Trash2 size={16} />Trash <span>{counts.trash}</span></button>
      <span role="status">{last && `${last.ids.length > 1 ? `${last.ids.length} tasks` : 'Task'} ${{ completed: 'done', archive: 'archived', trash: 'moved to Trash' }[last.tray]}`}</span>
      {last && <button className="undo-clear" onClick={() => { last.ids.forEach(id => leaving.current.get(id)?.remove()); restore(last.ids); setLast(undefined); }}>Undo</button>}
    </footer>
  </div>;
}

type RowProps = { task: Task; edit: Props['edit']; register: Props['register'] } & Record<'complete' | 'archive' | 'remove' | 'cycle', (task: Task, event: MouseEvent) => void>;

function TaskRow({ task, register, complete, cycle, archive, remove, edit }: RowProps) {
  const { title, about } = slipOf(task);
  return <li data-flip={task.id}>
    <button data-act="complete" className="desk-check" data-level={level(task)} aria-label={`Complete ${title}`} title="Complete" onClick={event => complete(task, event)} />
    <button ref={element => register(task.id, element)} className="desk-title" title="Edit task" onClick={() => edit(task.id)}>
      {task.imageUrl && <img src={task.imageUrl} alt="" />}{title}{about && <small>{about}</small>}
    </button>
    <span className="desk-actions">
      {task.sourceUrl && <a href={task.sourceUrl} target="_blank" rel="noreferrer">GitHub</a>}
      <button aria-label={`Change priority of ${title}, currently ${level(task).toUpperCase()}`} data-act="cycle" title="Change priority. P0 is Today." onClick={event => cycle(task, event)}>{level(task).toUpperCase()}</button>
      <button aria-label={`Archive ${title}`} data-act="archive" title="Archive" onClick={event => archive(task, event)}><Archive size={15} /></button>
      <button aria-label={`Delete ${title}`} data-act="remove" title="Move to Trash" onClick={event => remove(task, event)}><Trash2 size={15} /></button>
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
