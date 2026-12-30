'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileJson, Plus, Redo2, Search, Undo2, X } from 'lucide-react';
import { diffLines } from 'diff';
import { EditorView } from '@codemirror/view';
import { jsonLanguage } from '@codemirror/lang-json';
import { foldAll, unfoldAll } from '@codemirror/language';
import { openSearchPanel, gotoLine } from '@codemirror/search';
import { undo, redo } from '@codemirror/commands';
import { useTheme } from '@/components/theme-provider';
import JsonViewer from '@/components/json-viewer';
import { CopyButton } from '@/components/copy-button';
import type { ToolInput, ToolProps } from '@/lib/paste-routing';
import { formatJsonPathSegment, formatJsonSource, parseJson } from '@/lib/json-utils';
import { useSearchParams } from 'next/navigation';
import { newId, replaced, SCRAP_MAX_CHARS } from '@/lib/desk';
import { useKeepWork } from '@/lib/desk-store';
import { useFormatter } from './json-tool';
import { useJsonDiff } from './json-diff';
import { useBubble } from '../bubble';
import { ChoiceGroup } from '../choice-group';
import JsonCodeEditor from './json-code-editor';
import { JsonHeader, jumpToError, PREVIEW_LIMIT } from './json-workspace';
import styles from './json-workspace.module.css';

const SAMPLE = '{\n  "name": "My project",\n  "enabled": true,\n  "items": [\n    { "id": 1, "label": "First item" }\n  ]\n}';
const OUTLINE_LIMIT = 2000;
type Draft = { view: { current: EditorView | null }; id: number; name: string; original: string; text: string; /** Desk cards for the document and its comparison. */ card: string; diffCard: string };
type Panel = 'Outline' | 'Changes' | 'Tree' | null;
type Entry = { path: string; from: number; to: number; depth: number; value: string };

function outline(text: string) {
  const root = jsonLanguage.parser.parse(text).topNode;
  const entries: Entry[] = [];
  function visit(node: typeof root, path: string, depth: number) {
    if (depth > 80 || entries.length >= OUTLINE_LIMIT) return;
    const container = node.name === 'Object' || node.name === 'Array';
    entries.push({ path, depth, from: node.from, to: node.to,
      value: container ? node.name : text.slice(node.from, Math.min(node.to, node.from + 80)) });
    if (!container) return;
    let index = 0;
    for (let child = node.firstChild; child && entries.length < OUTLINE_LIMIT; child = child.nextSibling) {
      if (child.name === 'Property' && child.firstChild && child.lastChild) {
        const key = JSON.parse(text.slice(child.firstChild.from, child.firstChild.to)) as string;
        visit(child.lastChild, formatJsonPathSegment(path, key), depth + 1);
      } else if (node.name === 'Array' && !['[', ']', ','].includes(child.name)) {
        visit(child, formatJsonPathSegment(path, index++), depth + 1);
      }
    }
  }
  if (root.firstChild) visit(root.firstChild, '$', 0);
  return entries;
}

function Changes({ original, text }: Pick<Draft, 'original' | 'text'>) {
  const changes = useMemo(() => diffLines(original, text, { timeout: 80, maxEditLength: 4000 }), [original, text]);
  if (!changes) return <p>Too many changes for a live comparison.</p>;
  if (text === original) return <p>Edits will appear here as you make them.</p>;
  return <pre>{changes.map((chunk, i) => chunk.added ? <ins key={i}>{chunk.value}</ins>
    : chunk.removed ? <del key={i}>{chunk.value}</del> : chunk.value)}</pre>;
}

function draft(id: number, { text = '', name = id === 1 ? 'untitled.json' : `untitled-${id}.json`, compare, work = newId() }: ToolInput = {}): Draft {
  text = text.replace(/\r\n?/g, '\n');
  const other = newId();
  return { id, name, text, original: text, view: { current: null }, card: compare === undefined ? work : other, diffCard: compare === undefined ? other : work };
}

const modes = ['Format', 'Editor', 'Diff'] as const;
type Mode = typeof modes[number];

export default function JsonEditorTool({ initial }: ToolProps) {
  const route = useSearchParams().get('tool');
  const [mode, setMode] = useState<Mode>(route === 'json-editor' ? 'Editor' : 'Format');
  const editing = mode === 'Editor';
  const comparing = mode === 'Diff';
  const formatting = mode === 'Format';
  const windowRef = useBubble(comparing);
  useEffect(() => {
    if (route === 'json-editor') setMode('Editor');
    // Text sent from another tool opens formatted. Otherwise keep the mode you left.
    else if (initial) setMode(initial.compare === undefined ? 'Format' : 'Diff');
  }, [route, initial]);
  const [docs, setDocs] = useState(() => [draft(1, initial)]);
  const [active, setActive] = useState(1);
  const nextID = useRef(2);
  const lastInput = useRef(initial);
  const [indent, setIndent] = useState(2);
  const [panel, setPanel] = useState<Panel>(null);
  const [checked, setChecked] = useState('');
  const [position, setPosition] = useState(0);
  const [message, setMessage] = useState('');
  const { isDark } = useTheme();
  const activeTab = useRef<HTMLButtonElement>(null);
  const current = docs.find(doc => doc.id === active)!;
  const { name, text, original } = current;
  const activeView = current.view;
  const editor = () => activeView.current;
  const update = useCallback((value: string, filename?: string) => {
    setMessage('');
    setDocs(list => list.map(doc => doc.id === active ? { ...doc, text: value, name: filename ?? doc.name } : doc));
  }, [active]);
  const incoming = useRef(initial ? 1 : 0);
  const formatter = useFormatter(text, update, activeView, formatting && (route === 'json' || route === 'json-editor'), active, incoming.current === active);
  const diff = useJsonDiff(comparing, text, update, activeView, isDark, initial?.compare);
  // The last valid document stays on the desk.
  const [seen, setSeen] = useState({ active, text });
  // Decided while rendering, so new text is never saved over the earlier card. Text too long to keep is passed over.
  if (text.length <= SCRAP_MAX_CHARS && (seen.active !== active || seen.text !== text)) {
    setSeen({ active, text });
    // Something new pasted over the old text gets cards of its own.
    if (seen.active === active && replaced(seen.text, text)) setDocs(list => list.map(doc =>
      doc.id === active ? { ...doc, card: newId(), diffCard: newId() } : doc));
  }
  const kept = useMemo(() => {
    const compare = comparing && diff.right.trim() ? diff.right : undefined;
    if (!text.trim() || text.length + (compare?.length ?? 0) > SCRAP_MAX_CHARS || !parseJson(text).ok || (compare && !parseJson(compare).ok)) return null;
    return { id: compare ? current.diffCard : current.card, tool: 'json' as const, text, name, compare };
  }, [text, name, current.card, current.diffCard, comparing, diff.right]);
  const left = useRef(new Map(initial?.work ? [[initial.work, initial.text ?? '']] : []));
  useKeepWork(kept, left);
  useEffect(() => { if (incoming.current === active) incoming.current = 0; }, [active]);

  function add(input?: ToolInput) {
    const next = draft(nextID.current++, input);
    setDocs(list => [...list, next]);
    setActive(next.id);
  }

  useEffect(() => {
    if (!initial || initial === lastInput.current) return;
    lastInput.current = initial;
    // A card that is already open goes back to its own tab.
    const { work = '', text: value = '' } = initial;
    const open = docs.find(doc => (initial.compare === undefined ? doc.card : doc.diffCard) === work);
    const changedElsewhere = left.current.get(work) !== value;
    left.current.set(work, value);
    if (open) {
      setActive(open.id);
      // What you were typing here stays, unless another browser tab has changed the card since.
      if (changedElsewhere) {
        setSeen({ active: open.id, text: value });
        setDocs(list => list.map(doc => doc.id === open.id ? { ...doc, text: value } : doc));
      }
      return;
    }
    incoming.current = nextID.current;
    add(initial);
  // Runs once for each piece of work sent here, not on every edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  function close(doc: Draft) {
    if (doc.text !== doc.original && !window.confirm(`Discard changes to ${doc.name}?`)) return;
    const index = docs.indexOf(doc);
    const next = docs.filter(item => item !== doc);
    setDocs(next);
    if (doc.id === active) setActive(next[Math.min(index, next.length - 1)].id);
  }

  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setPosition(activeView.current?.state.selection.main.head ?? 0);
    setMessage('');
  }, [activeView, editing]);

  useEffect(() => {
    if (!editing) return;
    const timer = setTimeout(() => setChecked(text), 220);
    return () => clearTimeout(timer);
  }, [editing, text]);

  const result = useMemo(() => {
    if (!checked.trim()) return null;
    if (checked.length > PREVIEW_LIMIT) return { ...parseJson(checked), warning: '' };
    const info = formatJsonSource(checked, 0);
    return { ...info, warning: info.ok ? info.warning : '' };
  }, [checked]);
  const pending = checked !== text;
  const preview = text.length <= PREVIEW_LIMIT;
  const entries = useMemo(() => panel === 'Outline' && result?.ok && checked.length <= PREVIEW_LIMIT
    ? outline(checked) : [], [panel, checked, result]);
  const selected = entries.findLast(entry => entry.from <= position && entry.to >= position);

  function jump(entry: Entry) {
    const cm = editor();
    if (!cm || pending) return;
    cm.dispatch({ selection: { anchor: entry.from, head: entry.to }, effects: EditorView.scrollIntoView(entry.from, { y: 'center' }) });
    cm.focus();
  }

  function command(fn: (cm: EditorView) => boolean) {
    const cm = editor();
    if (cm) { fn(cm); cm.focus(); }
  }

  function format(spaces: number) {
    const formatted = formatJsonSource(text, spaces);
    if (formatted.ok) {
      formatter.formatted.current = formatted.text !== text && formatted.text.length <= 100000 ? formatted.text : null;
      update(formatted.text);
    }
    else { setChecked(text); setMessage(formatted.error.message); }
  }

  return <>
    <JsonHeader filename={name} text={text} onOpen={formatting ? formatter.load : (text, name) => add({ text, name })}>
      <ChoiceGroup className={styles.modes} aria-label="JSON mode">
        {modes.map(item => <button key={item} aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}
      </ChoiceGroup>
    </JsonHeader>
    <div ref={windowRef} className={styles.window} data-diff={comparing}>
    <div className={styles.panel} data-dragging={formatting && formatter.dragging} {...(formatting && formatter.drag)}>
      {editing && <>
      <div className={styles.tabs} role="group" aria-label="Open documents">
        {docs.map(doc => <div key={doc.id}>
          <button ref={doc === current ? activeTab : undefined} aria-pressed={doc === current} onClick={() => setActive(doc.id)} title={doc.name}>
            <FileJson size={14}/><span>{doc.name}</span>{doc.text !== doc.original && ' •'}
          </button>
          {docs.length > 1 && <button title="Close tab" aria-label={`Close ${doc.name}`} onClick={() => close(doc)}><X size={13}/></button>}
        </div>)}
        <button className={styles.new} title="New document" aria-label="New document" onClick={() => add()}><Plus size={16} /></button>
      </div>
      <div className={styles.toolbar}>
        <button title="Undo" aria-label="Undo" onClick={() => command(undo)}><Undo2 size={15}/></button>
        <button title="Redo" aria-label="Redo" onClick={() => command(redo)}><Redo2 size={15}/></button>
        <button title="Find and replace" onClick={() => command(openSearchPanel)}><Search size={14}/>Find</button>
        <button onClick={() => format(indent)} disabled={!text.trim()}>Format</button>
        {(['Outline','Changes'] as const).map(p => <button key={p} aria-pressed={panel === p} onClick={() => setPanel(panel === p ? null : p)}>{p}</button>)}
        <select className={styles.more} aria-label="More editor actions" value="" onChange={event => {
          switch (event.target.value) {
            case 'tree': setPanel(panel === 'Tree' ? null : 'Tree'); break;
            case 'goto': command(gotoLine); break;
            case 'fold': command(foldAll); break;
            case 'unfold': command(unfoldAll); break;
            case 'minify': format(0); break;
            case 'indent': {
              const spaces = indent === 2 ? 4 : 2;
              setIndent(spaces);
              if (text.trim()) format(spaces);
              break;
            }
            case 'restore': update(original); break;
            case 'formatter': setMode('Format'); break;
          }
        }}>
          <option value="">More…</option>
          <option value="tree">{panel === 'Tree' ? 'Hide' : 'Show'} live tree</option>
          <option value="goto">Go to line</option><option value="fold">Fold all</option><option value="unfold">Unfold all</option>
          <option value="minify" disabled={!text.trim()}>Minify</option>
          <option value="indent">Use {indent === 2 ? 4 : 2} spaces</option>
          <option value="restore" disabled={original === text}>Restore initial text</option>
          <option value="formatter">Inspect in Formatter</option>
        </select>
      </div>
      </>}
      {formatting && formatter.toolbar}
      {comparing && diff.toolbar}
      <div className={editing ? styles.split : styles.stage}>
        {docs.map(doc => (
          <div className={styles.code} key={doc.id} hidden={doc !== current || (formatting && formatter.view !== 'JSON')}>
            <JsonCodeEditor formatted={doc === current ? formatter.formatted : undefined} editor={doc.view} value={doc.text} isDark={isDark} lines={comparing && doc === current ? diff.lines : undefined}
              hint="Paste JSON here, or open a file…"
              onChange={formatting && doc === current ? formatter.change : value => { if (doc === current && value !== text) update(value); }}
              onCursor={doc === current ? setPosition : undefined} />
          </div>
        ))}
        {formatting && formatter.inspection}
        {editing && panel && <aside className={styles.side}>
          <header>{panel}<button aria-label="Close panel" onClick={() => setPanel(null)}><X size={15}/></button></header>
          {!preview ? <p>Preview is paused for large documents. Editing, formatting and download remain available.</p> :
            panel === 'Changes' ? <Changes original={original} text={text} /> :
            pending ? <p>Checking JSON…</p> : !result?.ok ? <p>{text ? 'Fix the syntax to browse this document.' : 'Start typing or paste JSON here.'}</p> :
            panel === 'Tree' ? result.warning ? <p>{result.warning}. Use Outline to see every value.</p> :
              <div className="px-4 font-mono text-sm leading-7"><JsonViewer data={result.data} /></div> :
              <>
                {entries.map(entry => <button key={entry.from} title={entry.path} aria-pressed={entry === selected}
                  style={{ paddingLeft: 10 + Math.min(5, entry.depth) * 10 }} onClick={() => jump(entry)}>
                  {entry.path}<small>{entry.value}</small>
                </button>)}
                {entries.length >= OUTLINE_LIMIT && <p>Showing the first {OUTLINE_LIMIT} entries.</p>}
              </>}
        </aside>}
      </div>
      {formatting && formatter.footer}
      {editing && <div className={styles.status} role="status">
        {!text.trim() ? <button onClick={() => update(SAMPLE)}>Try a sample</button> :
          pending ? 'Checking JSON…' : result && !result.ok ? <>
            <span className={styles.error}>{result.error.message}</span>
            <button onClick={() => { const cm = editor(); if (cm) jumpToError(cm, result.error); }}>Go to error</button>
          </> : <span>{message || result?.warning || 'Valid JSON'} · {text.length.toLocaleString()} characters</span>}
        {selected && !pending && <CopyButton text={selected.path} label={selected.path} size={13} title="Copy path" />}
        <span>Tabs last until reload. Download to keep changes.</span>
      </div>}
    </div>
    {diff.pane}
    </div>
  </>;
}
