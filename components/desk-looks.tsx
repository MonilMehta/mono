'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Archive, ArrowUpRight, CheckCircle2, Pin, Trash2 } from 'lucide-react';
import { ago, CLOCK_ID, PULLS_ID, type Scrap } from '@/lib/desk';
import { ScrapContent, ScrapIcon, scrapLine, scrapTitle } from './desk-scrap';

export type Look = 'mat' | 'ink' | 'night' | 'colour';
const LOOKS: { id: Look; label: string; dark?: boolean }[] = [{ id: 'ink', label: 'Ink' }, { id: 'night', label: 'Night', dark: true }, { id: 'colour', label: 'Colour' }];
const KEY = 'mono-look';
const listeners = new Set<() => void>();
let chosen: Look | undefined;

function readLook(): Look {
  if (chosen) return chosen;
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* Use the first look. */ }
  return chosen = LOOKS.find(look => look.id === saved)?.id ?? 'ink';
}

export function useLook() {
  const look = useSyncExternalStore<Look | undefined>(listener => { listeners.add(listener); return () => listeners.delete(listener); }, readLook, () => undefined);
  useEffect(() => { if (look) document.documentElement.dataset.look = look; }, [look]);
  return look;
}

/** Only here while the designs are being compared. */
export function LookSwitcher({ look, isDark, changeTheme }: { look?: Look; isDark: boolean; changeTheme: (theme: 'dark' | 'light') => void }) {
  return <nav className="look-switcher" aria-label="Compare designs">
    {LOOKS.map(({ id, label, dark = false }) => <button key={id} aria-pressed={look === id} onClick={() => {
      chosen = id;
      try { localStorage.setItem(KEY, id); } catch { /* Session only. */ }
      if (dark !== isDark) changeTheme(dark ? 'dark' : 'light');
      listeners.forEach(listener => listener());
    }}>{label}</button>)}
  </nav>;
}

type Task = { id: string; text: string; priority?: 'p0' | 'p1' | 'p2'; imageUrl?: string; createdAt: number };
type Props = {
  look: Look;
  tasks: Task[];
  recent: Scrap[];
  now: number;
  query: string;
  composer: ReactNode;
  search: ReactNode;
  undo: ReactNode;
  copied: boolean;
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
  copyTime: () => void;
  addExamples: () => void;
  drawer: (view: 'archive' | 'completed' | 'trash') => void;
};

const order = { p0: 0, p1: 1, p2: 2 };
const level = (task: Task) => task.priority ?? 'p2';

export function DeskLook(props: Props) {
  const tasks = [...props.tasks].sort((a, b) => order[level(a)] - order[level(b)]);
  const recent = props.recent.filter(scrap => scrap.id !== CLOCK_ID);
  const Page = props.look === 'night' ? Night : props.look === 'colour' ? Colour : Ink;
  return <>
    <Page {...props} tasks={tasks} recent={recent} />
    {!tasks.length && !recent.length && !props.query && <button className="look-examples" onClick={props.addExamples}>Add examples</button>}
  </>;
}

function Done({ task, complete }: { task: Task } & Pick<Props, 'complete'>) {
  return <button className="look-check" data-level={level(task)} aria-label={`Complete ${task.text}`} title="Complete" onClick={() => complete(task.id)} />;
}

function TaskActions({ task, cycle, archive, remove }: { task: Task } & Pick<Props, 'cycle' | 'archive' | 'remove'>) {
  return <span className="look-actions">
    <button aria-label={`Change priority of ${task.text}, currently ${level(task).toUpperCase()}`} title="Change priority. P0 is Today." onClick={() => cycle(task.id)}>{level(task).toUpperCase()}</button>
    <button aria-label={`Archive ${task.text}`} title="Archive" onClick={() => archive(task.id)}><Archive size={15} /></button>
    <button aria-label={`Delete ${task.text}`} title="Move to Trash" onClick={() => remove(task.id)}><Trash2 size={15} /></button>
  </span>;
}

function ScrapActions({ scrap, clear, pin }: { scrap: Scrap } & Pick<Props, 'clear' | 'pin'>) {
  return <span className="look-actions">
    {!scrap.unsaved && scrap.id !== PULLS_ID && <button aria-pressed={Boolean(scrap.pinned)} aria-label={`${scrap.pinned ? 'Unpin' : 'Pin'} ${scrapTitle(scrap)}`} title={scrap.pinned ? 'Unpin' : 'Pin to keep. Loose work clears after a week.'} onClick={() => pin(scrap)}><Pin size={15} fill={scrap.pinned ? 'currentColor' : 'none'} /></button>}
    <button aria-label={`Remove ${scrapTitle(scrap)}`} title="Remove" onClick={() => clear(scrap)}><Trash2 size={15} /></button>
  </span>;
}

function Drawers({ counts, drawer }: Pick<Props, 'counts' | 'drawer'>) {
  return <footer className="look-drawers">
    <button onClick={() => drawer('completed')} aria-label="Open completed items"><CheckCircle2 size={15} />Completed <span>{counts.completed}</span></button>
    <button onClick={() => drawer('archive')} aria-label="Open archived items"><Archive size={15} />Archive <span>{counts.archive}</span></button>
    <button onClick={() => drawer('trash')} aria-label="Open Trash"><Trash2 size={15} />Trash <span>{counts.trash}</span></button>
  </footer>;
}

const when = (scrap: Scrap, { note, now }: Pick<Props, 'note' | 'now'>) => note(scrap) ?? (scrap.unsaved ? 'Not saved' : ago(scrap.usedAt, now));
const words = (task: Task) => { const [title, ...rest] = task.text.split('\n'); return { title, detail: rest.join(' ').trim() }; };

/* ---------- Ink: one strip of colour, then type on white ---------- */

function Ink(props: Props) {
  const { tasks, recent, composer, search, undo, register, edit, open, pulls } = props;
  const today = tasks.filter(task => level(task) === 'p0'), rest = tasks.filter(task => level(task) !== 'p0');
  const date = new Date(props.now);
  const rows = (list: Task[], big?: boolean) => list.map(task => {
    const { title, detail } = words(task);
    return <li key={task.id} className={big ? 'is-big' : undefined}>
      <Done task={task} {...props} />
      <button ref={element => register(task.id, element)} className="look-title" title="Edit task" onClick={() => edit(task.id)}>{task.imageUrl && <img src={task.imageUrl} alt="" />}{title}{detail && <small>{detail}</small>}</button>
      <TaskActions task={task} {...props} />
    </li>;
  });
  return <div className="look-ink">
    <DayBand now={props.now} />
    <header>
      <h1>{date.toLocaleDateString('en', { weekday: 'long' })}<span>{date.toLocaleDateString('en', { day: 'numeric', month: 'long' })}</span></h1>
      {search}
    </header>
    <div className="ink-columns">
      <section aria-label="Tasks">
        {composer}
        {today.length > 0 && <><h2>Today</h2><ul>{rows(today, true)}</ul></>}
        {rest.length > 0 && <><h2>{today.length ? 'Next' : 'Tasks'}</h2><ul>{rows(rest)}</ul></>}
        <Drawers {...props} />
      </section>
      <section aria-label="Recent work">
        <h2>Recent work {undo}</h2>
        {!recent.length && <p className="look-empty">Paste anything here. It opens in the right tool and stays on this page.</p>}
        {recent.map(scrap => <article key={scrap.id} data-work={scrap.id}>
          <button ref={element => register(scrap.id, element)} onClick={event => open(scrap, event.currentTarget.parentElement)} aria-label={`Open ${scrapTitle(scrap)}`} />
          <h3>{scrapTitle(scrap)}<small>{when(scrap, props)}</small></h3>
          {scrap.id === PULLS_ID ? pulls : <ScrapContent scrap={scrap} />}
          <ScrapActions scrap={scrap} {...props} />
        </article>)}
      </section>
    </div>
  </div>;
}

const CELL = 6, ROWS = 26;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A still picture that belongs to one day. The sun sits where the day has got to. */
function DayBand({ now }: { now: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const date = new Date(now), seed = date.getFullYear() * 400 + date.getMonth() * 32 + date.getDate(), part = Math.floor((date.getHours() * 60 + date.getMinutes()) / 10) / 144;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.ceil(entry.contentRect.width / CELL)));
    observer.observe(canvas.current!.parentElement!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = canvas.current, brush = element?.getContext('2d');
    if (!element || !brush || !width) return;
    const density = Math.min(2, devicePixelRatio || 1);
    element.width = width * CELL * density; element.height = ROWS * CELL * density;
    element.style.width = `${width * CELL}px`;
    brush.scale(density, density);
    const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v); };
    const smooth = (x: number, y: number) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
    };
    const sunX = Math.round(6 + part * (width - 12)), sunY = Math.round(ROWS * (.72 - Math.sin(part * Math.PI) * .42));
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < width; x++) {
      const slant = x + y * 2.6;
      // Long strokes, laid down at an angle, that run dry toward the bottom.
      const stroke = smooth(slant * .022, y * .1 + x * .008) * .7 + smooth(slant * .07, y * .45) * .24 + smooth(x * .4, y * .8) * .06;
      const dither = (BAYER[(y % 4) * 4 + x % 4] + .5) / 16 - .5;
      const depth = stroke + .2 - (y / ROWS) ** 1.25 * .78 + dither * .13;
      const reach = Math.hypot(x - sunX, y - sunY) + dither * .25;
      const ink = reach < 4.6 ? 'sun' : reach < 6.2 ? 'yellow' : depth > .6 ? 'yellow' : depth > .47 ? 'orange' : depth > .41 ? 'red' : depth > .29 ? 'blue' : depth > .23 ? 'black' : null;
      if (!ink) continue;
      brush.fillStyle = { sun: '#f2543d', yellow: '#ffd83d', orange: '#ff9b3f', red: '#f2543d', blue: '#3d5bf2', black: '#17171a' }[ink];
      brush.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
    }
  }, [width, seed, part]);
  return <div className="day-band" aria-hidden="true"><canvas ref={canvas} /></div>;
}

/* ---------- Night: panes, with something already open ---------- */

function Night(props: Props) {
  const { tasks, recent, composer, search, undo, register, edit, open, pulls } = props;
  // Something new on the list takes over the preview.
  const newest = recent[0]?.id;
  const [picked, setPicked] = useState<{ id: string; newest?: string }>();
  const shown = (picked?.newest === newest ? recent.find(scrap => scrap.id === picked?.id) : undefined) ?? recent[0];
  const groups = ([['Today', 'p0'], ['Next', 'p1'], ['Later', 'p2']] as const).map(([label, key]) => ({ label, list: tasks.filter(task => level(task) === key) })).filter(group => group.list.length);
  return <div className="look-night">
    <header><h1>Desk</h1>{undo}{search}</header>
    <div className="night-panes">
      <section aria-label="Tasks">
        <h2>Tasks<span>{tasks.length}</span></h2>
        <div className="night-scroll">
          {!tasks.length && <p className="look-empty">Nothing to do yet.</p>}
          {groups.map(({ label, list }) => <div key={label}><h3>{label}</h3><ul>{list.map(task => {
            const { title, detail } = words(task);
            return <li key={task.id}>
              <Done task={task} {...props} />
              <button ref={element => register(task.id, element)} className="look-title" title="Edit task" onClick={() => edit(task.id)}>{title}{detail && <small>{detail}</small>}</button>
              <TaskActions task={task} {...props} />
            </li>;
          })}</ul></div>)}
        </div>
        {composer}
      </section>
      <section aria-label="Recent work">
        <h2>Recent<span>{recent.length}</span></h2>
        <div className="night-scroll">
          {!recent.length && <p className="look-empty">Paste anything. It lands here and shows on the right.</p>}
          <ul>{recent.map(scrap => <li key={scrap.id} data-work={scrap.id} data-shown={scrap === shown || undefined}>
            <button ref={element => register(scrap.id, element)} className="look-title" aria-pressed={scrap === shown} onClick={event => {
              // On a phone there is no preview beside the list.
              if (matchMedia('(width < 960px)').matches) open(scrap); else if (event.detail > 1) open(scrap); else setPicked({ id: scrap.id, newest });
            }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); open(scrap); } }}>
              <ScrapIcon scrap={scrap} size={15} /><span>{scrapTitle(scrap)}<small>{scrapLine(scrap)}</small></span><time>{when(scrap, props)}</time>
            </button>
          </li>)}</ul>
        </div>
        <Drawers {...props} />
      </section>
      <section aria-label="Preview" className="night-preview">
        {shown ? <>
          <h2>{scrapTitle(shown)}<span>{when(shown, props)}</span><ScrapActions scrap={shown} {...props} /><button className="night-open" onClick={() => open(shown)}>Open<ArrowUpRight size={14} /></button></h2>
          <div className="night-scroll">{shown.id === PULLS_ID ? pulls : <ScrapContent scrap={shown} full />}</div>
        </> : <p className="look-empty">Your latest JSON, diff or note shows here.</p>}
      </section>
    </div>
  </div>;
}

/* ---------- Colour: the work is the colour ---------- */

function UnixTile({ copied, copyTime }: Pick<Props, 'copied' | 'copyTime'>) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000); return () => clearInterval(timer); }, []);
  const date = new Date(now);
  return <button className="tile tile-time" onClick={copyTime} title="Copy Unix time">
    <strong>{date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</strong>
    <span role="status">{copied ? 'Copied' : Math.floor(now / 1000)}</span>
  </button>;
}

function Colour(props: Props) {
  const { tasks, recent, composer, search, undo, register, edit, open, pulls, query } = props;
  const today = tasks.filter(task => level(task) === 'p0'), rest = tasks.filter(task => level(task) !== 'p0');
  return <div className="look-colour">
    <header><h1>Desk</h1>{undo}{search}</header>
    <div className="tiles">
      {!query && <div className="tile tile-new">{composer}</div>}
      {!query && <UnixTile {...props} />}
      {!recent.length && !query && <p className="tile tile-hint">Paste anything. It becomes a block here and opens in the right tool.</p>}
      {today.length > 0 && <section className="tile tile-today" aria-label="Today"><h2>Today</h2><ul>{today.map(task => <li key={task.id}>
        <Done task={task} {...props} />
        <button ref={element => register(task.id, element)} className="look-title" title="Edit task" onClick={() => edit(task.id)}>{words(task).title}</button>
        <TaskActions task={task} {...props} />
      </li>)}</ul></section>}
      {recent.map(scrap => <article key={scrap.id} data-work={scrap.id} data-tool={scrap.compare === undefined ? scrap.tool : 'diff'} className="tile tile-work">
        <button ref={element => register(scrap.id, element)} onClick={event => open(scrap, event.currentTarget.parentElement)} aria-label={`Open ${scrapTitle(scrap)}`} />
        <h2>{scrapTitle(scrap)}<small>{when(scrap, props)}</small></h2>
        {scrap.id === PULLS_ID ? pulls : <ScrapContent scrap={scrap} />}
        <ScrapActions scrap={scrap} {...props} />
      </article>)}
      {rest.map(task => { const { title, detail } = words(task); return <article key={task.id} className="tile tile-task" data-level={level(task)}>
        <button ref={element => register(task.id, element)} className="look-title" title="Edit task" onClick={() => edit(task.id)}>{task.imageUrl && <img src={task.imageUrl} alt="" />}<span>{title}</span>{detail && <small>{detail}</small>}</button>
        <Done task={task} {...props} />
        <TaskActions task={task} {...props} />
      </article>; })}
    </div>
    <Drawers {...props} />
  </div>;
}
