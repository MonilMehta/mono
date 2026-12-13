'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Search, Undo2, X } from 'lucide-react';
import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import JsonViewer, { type ExpandMode } from '@/components/json-viewer';
import { useTheme } from '@/components/theme-provider';
import type { ToolProps } from '@/lib/paste-routing';
import {
  deleteAtPath, extractRootArrayFields, flattenJson, formatBytes, formatJsonSource, parseJson,
  queryJsonPath, removeJsonKey, renameJsonKey, sortJsonKeys, unflattenJson,
} from '@/lib/json-utils';
import { CopyButton } from '@/components/copy-button';
import { JsonRecords, recordSets } from './json-records';
import JsonCodeEditor from './json-code-editor';
import { JsonHeader, jumpToError, PREVIEW_LIMIT } from './json-workspace';
import styles from './json-workspace.module.css';

const MANUAL_VALIDATION_CHARS = 5_000_000;
const SAMPLE_JSON = JSON.stringify({
  edition: 'The Sunday Paper',
  articles: [{ title: 'The last ferry', pages: [2, 3] }, { title: 'At the bookstall', pages: [4] }],
  availableOffline: true,
});

type View = 'JSON' | 'Tree' | 'Table' | 'Query' | 'Transform';

function check(text: string) {
  if (text.length > PREVIEW_LIMIT) return { ...parseJson(text), stats: null };
  const result = formatJsonSource(text, 0);
  return { ...result, stats: result.ok ? result : null };
}

export default function JsonTool({ initial }: ToolProps) {
  const [text, setText] = useState(initial?.text ?? '');
  const [filename, setFilename] = useState(initial?.name ?? 'data.json');
  const [checked, setChecked] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('JSON');
  const [dragging, setDragging] = useState(false);
  const [indent, setIndent] = useState(2);
  const { isDark } = useTheme();
  const editor = useRef<EditorView | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const result = useMemo(() => checked.trim() ? check(checked) : null, [checked]);
  const ready = checked === text && result?.ok;
  const error = checked === text && result && !result.ok ? result.error : null;
  const manual = text.length > MANUAL_VALIDATION_CHARS && checked !== text;
  const stats = result?.stats;
  const large = text.length > PREVIEW_LIMIT || !!(stats && (stats.keys > 5000 || stats.depth > 100));
  const canInspect = ready && !stats?.warning;
  const data = result?.ok ? result.data : null;
  const sets = useMemo(() => canInspect && !large ? recordSets(data) : [], [canInspect, large, data]);

  const replace = useCallback((value: string, message: string) => {
    clearTimeout(timer.current);
    setView('JSON');
    setText(value);
    setChecked(value);
    setNotice(message);
    const cm = editor.current;
    if (!cm) return;
    cm.scrollDOM.scrollTop = cm.scrollDOM.scrollLeft = 0;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Only the visible lines settle into place. Keep the caret and input mounted.
      requestAnimationFrame(() => {
        const lines = cm.contentDOM.querySelectorAll('.cm-line');
        lines.forEach((line, index) => {
          if (index > 35) return;
          line.animate([{ opacity: .3, transform: 'translate(-4px, -4px)' }, { opacity: 1, transform: 'none' }],
            { duration: 180, delay: Math.min(index * 9, 85), fill: 'backwards', easing: 'cubic-bezier(.23,1,.32,1)' });
        });
      });
    }
  }, []);

  const format = useCallback((source: string, spaces: number) => {
    clearTimeout(timer.current);
    if (!source.trim() || source.length > PREVIEW_LIMIT) {
      setChecked(source);
      return;
    }
    const next = formatJsonSource(source, spaces, true);
    if (!next.ok) {
      setChecked(source);
      setNotice(parseJson(source).ok ? next.error.message : 'Could not repair automatically.');
      return;
    }
    replace(next.text, next.changes.length ? 'Repaired · ' + next.changes.join(', ') : spaces ? 'Formatted' : 'Minified');
  }, [replace]);

  const load = useCallback((input: string, name = 'data.json') => {
    const source = input.replace(/\r\n?/g, '\n');
    clearTimeout(timer.current);
    setView('JSON');
    setFilename(name);
    setText(source);
    setChecked('');
    setNotice('');
    if (source.length <= MANUAL_VALIDATION_CHARS) timer.current = setTimeout(() => format(source, indent), 85);
  }, [format, indent]);

  const firstInput = useRef(initial);
  useEffect(() => {
    if (firstInput.current?.text !== undefined) load(firstInput.current.text, firstInput.current.name);
    return () => clearTimeout(timer.current);
    // Initial input is consumed once. Changing indentation should never reset the document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(source: string, pasted: boolean) {
    if (source === text) return;
    clearTimeout(timer.current);
    setText(source);
    setNotice('');
    setView('JSON');
    if (!source.trim() || source.length > MANUAL_VALIDATION_CHARS) { setChecked(''); return; }
    if (pasted) timer.current = setTimeout(() => format(source, indent), 85);
    else timer.current = setTimeout(() => setChecked(source), source.length > PREVIEW_LIMIT ? 700 : 240);
  }

  function undoChange() {
    const cm = editor.current;
    if (!cm) return;
    setView('JSON');
    undo(cm);
    cm.focus();
  }

  function applyData(next: unknown) {
    replace(JSON.stringify(next, null, indent), 'Updated');
  }

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || document.querySelector('[role=dialog]')) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        format(text, indent);
      }
      if (event.key === 'f' && view === 'Tree') {
        event.preventDefault();
        document.getElementById('json-search')?.focus();
      }
    }
    window.addEventListener('keydown', shortcuts, true);
    return () => window.removeEventListener('keydown', shortcuts, true);
  }, [view, text, indent, format]);

  return <>
    <JsonHeader title="JSON Formatter" text={text} filename={filename} onOpen={load} />
    <div className={styles.panel} data-dragging={dragging}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDropCapture={async e => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        try {
          if (file) load(await file.text(), file.name);
          else if (e.dataTransfer.getData('text/plain')) load(e.dataTransfer.getData('text/plain'));
        } catch { setNotice('Could not read the file.'); }
      }}>
      <div className={styles.toolbar}>
        <button onClick={undoChange} title="Undo" aria-label="Undo"><Undo2 size={15}/></button>
        <button onClick={() => editor.current && openSearchPanel(editor.current)} disabled={view !== 'JSON' || !!large} title="Find" aria-label="Find"><Search size={15}/></button>
        {view === 'JSON' && <>
          <select aria-label="Indentation" value={indent} onChange={event => {
            const spaces = Number(event.target.value);
            setIndent(spaces);
            if (text.trim() && !error && text.length <= PREVIEW_LIMIT) format(text, spaces);
          }}>
            <option value={2}>2 spaces</option><option value={4}>4 spaces</option>
          </select>
          <button onClick={() => format(text, 0)} disabled={!text.trim() || text.length > PREVIEW_LIMIT}>Minify</button>
          <button className={styles.primary} title="Format or repair (⌘ Enter)" disabled={!text.trim()} onClick={() => format(text, indent)}>
            {text.length > PREVIEW_LIMIT ? 'Validate' : error ? 'Repair' : 'Format'}
          </button>
        </>}
        <div className={styles.end}>
          {!text ? <button onClick={() => load(SAMPLE_JSON)}>Try a sample</button> :
            <button aria-label="Clear JSON" title="Clear JSON" onClick={() => { load(''); editor.current?.focus(); }}><X size={16}/></button>}
        </div>
      </div>
      <div className={styles.stage}>
        <div hidden={view !== 'JSON'} className={styles.code}>
          <JsonCodeEditor editor={editor} isDark={isDark} value={text} onChange={change} hint="Paste JSON or drop a file to format it here…" />
        </div>
        {view === 'Tree' && <Tree data={data} remove={path => applyData(deleteAtPath(data, path))}/>}
        {view === 'Table' && sets.length > 0 && <div className={styles.inspection}><JsonRecords sets={sets} /></div>}
        {view === 'Query' && <QueryPanel data={data} large={large} />}
        {view === 'Transform' && <TransformPanel data={data} apply={applyData} />}
      </div>
      <div className={styles.status} role="status">
        {manual ? 'Over 5 million characters. Choose Validate to check this response.' :
          error ? <><span className={styles.error}>{notice} {error.message}</span>
            <button onClick={() => editor.current && jumpToError(editor.current, error)}>Go to error</button></> :
          !text.trim() ? notice || 'Formats and repairs pasted JSON on this device.' :
          !ready ? 'Checking JSON…' : <>
            <span>{notice || 'Valid'} · {formatBytes(new Blob([text]).size)}</span>
            {stats?.warning ? <span>{stats.warning}. Object views paused.</span> :
              large ? <span>Large payload · Source and JSONPath available</span> :
              stats && <span title={`Depth ${stats.depth} · ${stats.arrays} array${stats.arrays === 1 ? '' : 's'} · ${stats.compactLength} minified characters`}>
                {stats.keys} {stats.keys === 1 ? 'key' : 'keys'} · {text.includes('\n') ? text.split('\n').length + ' lines' : '1 line'}</span>}
          </>}
      </div>
      {canInspect && <div className={styles.views} role="group" aria-label="JSON views">
        {(['JSON', 'Tree', 'Table', 'Query', 'Transform'] as const).filter(v => (!large || v === 'JSON' || v === 'Query') && (v !== 'Table' || !!sets.length)).map(v =>
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v}>{v}</button>)}
      </div>}
      {dragging && <div className={styles.drop}>Drop JSON here</div>}
    </div>
  </>;
}

function Tree({ data, remove }: { data: unknown; remove: (path: string) => void }) {
  const [search, setSearch] = useState('');
  const [expandMode, setExpandMode] = useState<ExpandMode>('default');
  const root = useRef<HTMLDivElement>(null);
  const [match, setMatch] = useState(0);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const marks = root.current?.querySelectorAll('.highlight-mark');
    setCount(marks?.length ?? 0);
    if (!marks?.length) return;
    marks.forEach((element, i) => element.toggleAttribute('data-active', i === match));
    marks[match]?.setAttribute('data-active', 'true');
    marks[match]?.scrollIntoView({ block: 'nearest' });
  }, [match, search, expandMode, data]);
  function move(direction: number) {
    if (count) setMatch(i => (i + count + direction) % count);
  }
  return <div className={styles.tree}>
    <div className={styles.toolbar}>
      <input id="json-search" type="search" placeholder="Search keys and values…" aria-label="Search keys and values" value={search}
        onChange={e => { setSearch(e.target.value); setMatch(0); setExpandMode('default'); }}
        onKeyDown={e => { if (e.key === 'Enter') move(e.shiftKey ? -1 : 1); }} />
      {search && <>
        <small>{count ? match + 1 : 0}/{count}</small>
        <button title="Previous match" onClick={() => move(-1)}><ChevronUp size={15}/></button>
        <button title="Next match" onClick={() => move(1)}><ChevronDown size={15}/></button>
      </>}
      <button title="Expand all" onClick={() => setExpandMode('all')}><ChevronsUpDown size={15}/></button>
      <button title="Collapse all" onClick={() => setExpandMode('collapse')}><ChevronsDownUp size={15}/></button>
      {expandMode !== 'default' && <button onClick={() => setExpandMode('default')}>Reset</button>}
    </div>
    <div className={styles.inspection} ref={root}>
      <JsonViewer data={data} searchQuery={search} expandMode={expandMode} onDelete={remove} />
    </div>
  </div>;
}

function QueryPanel({ data, large }: { data: unknown; large: boolean }) {
  const [input, setInput] = useState('$');
  const [query, setQuery] = useState('');
  const result = useMemo(() => {
    if (!query) return null;
    try { return { matches: queryJsonPath(data, query, 100), error: '' }; }
    catch (error) { return { matches: [], error: error instanceof Error ? error.message : 'Invalid query' }; }
  }, [data, query]);
  return <section className={styles.inspection}>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setQuery(input); }}>
      <input value={input} onChange={e => { setInput(e.target.value); setQuery(''); }} aria-label="JSONPath" placeholder="$.data.users[*].email"
        className="min-w-0 flex-1 rounded-xl border border-border bg-secondary/40 px-3 py-2 font-mono text-sm" />
      <button className="gum-button px-4 text-sm">Run</button>
    </form>
    {!result && <p className="mt-4 text-sm text-muted-foreground">Use a JSONPath such as <code>$.articles[*].title</code> to find values.</p>}
    {result && (result.error ? <p className={styles.error}>{result.error}</p> : <>
      <div className="my-3 flex items-center justify-between text-xs">{result.matches.length} {result.matches.length === 1 ? 'match' : 'matches'}
        {!large && !!result.matches.length && <CopyButton text={() => JSON.stringify(result.matches, null, 2)} label="Copy results" className="inline-flex gap-2" />}
      </div>
      {result.matches.slice(0,20).map(match => <div key={match.path} className="border-t border-border py-2">
        <code className="text-xs">{match.path}</code>
        <pre className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{formatQueryValue(match.value)}</pre>
      </div>)}
      {result.matches.length > 20 && <p className="text-xs">Showing the first 20 of at most 100 matches.</p>}
    </>)}
  </section>;
}

function TransformPanel({ data: parsedData, apply: applyParsedData }: { data: unknown; apply: (data: unknown) => void }) {
  const [transformError, setTransformError] = useState('');
  const [extractFields, setExtractFields] = useState('');
  const [renameFrom, setRenameFrom] = useState('');
  const [renameTo, setRenameTo] = useState('');
  const [removeKey, setRemoveKey] = useState('');
  const runTransform = (operation: 'sort' | 'flatten' | 'unflatten' | 'extract' | 'rename' | 'remove') => {
    try {
      const nextData =
        operation === 'sort' ? sortJsonKeys(parsedData) :
        operation === 'flatten' ? flattenJson(parsedData) :
        operation === 'unflatten' ? unflattenJson(parsedData) :
        operation === 'extract' ? extractRootArrayFields(parsedData, extractFields.split(',')) :
        operation === 'rename' ? renameJsonKey(parsedData, renameFrom, renameTo) :
        removeJsonKey(parsedData, removeKey);
      applyParsedData(nextData);
      setTransformError('');
    } catch (error) {
      setTransformError(error instanceof Error ? error.message : 'Could not transform this payload');
    }
  };

  return <section className={styles.inspection}>
    <p className="mb-4 text-sm text-muted-foreground">Changes apply in place. Undo brings your previous JSON back.</p>
    <div className="flex flex-wrap gap-2">
      <TransformButton label="Sort keys" onClick={() => runTransform('sort')} />
      <TransformButton label="Flatten" onClick={() => runTransform('flatten')} />
      <TransformButton label="Unflatten" onClick={() => runTransform('unflatten')} />
    </div>
    <div className="grid gap-3 lg:grid-cols-3">
      <TransformField value={extractFields} onChange={setExtractFields} placeholder="id, email, status" action="Extract root-array fields" onAction={() => runTransform('extract')} />
      <div className="flex gap-2">
        <input value={renameFrom} onChange={(event) => setRenameFrom(event.target.value)} placeholder="Current key" className="min-w-0 flex-1 rounded-xl border border-border/45 bg-secondary/35 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20" />
        <input value={renameTo} onChange={(event) => setRenameTo(event.target.value)} placeholder="New key" className="min-w-0 flex-1 rounded-xl border border-border/45 bg-secondary/35 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20" />
        <TransformButton label="Rename" onClick={() => runTransform('rename')} />
      </div>
      <TransformField value={removeKey} onChange={setRemoveKey} placeholder="Key name" action="Remove matching keys" onAction={() => runTransform('remove')} />
    </div>
    {transformError && <p className="text-xs text-destructive">{transformError}</p>}
  </section>;
}

function TransformButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="shrink-0 rounded-xl border border-border/50 bg-secondary/45 px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      {label}
    </button>
  );
}

function TransformField({
  value,
  onChange,
  placeholder,
  action,
  onAction,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex gap-2">
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-xl border border-border/45 bg-secondary/35 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/20"
      />
      <TransformButton label={action} onClick={onAction} />
    </div>
  );
}

function formatQueryValue(value: unknown): string {
  const preview = (current: unknown, depth: number): unknown => {
    if (depth >= 3) return '…';
    if (Array.isArray(current)) {
      const items = current.slice(0, 8).map((item) => preview(item, depth + 1));
      return current.length > 8 ? [...items, `… ${current.length - 8} more`] : items;
    }
    if (current !== null && typeof current === 'object') {
      const result: Record<string, unknown> = Object.create(null);
      let count = 0;
      for (const key in current) {
        if (!Object.hasOwn(current, key)) continue;
        if (count === 8) {
          result['…'] = 'more keys';
          break;
        }
        result[key] = preview((current as Record<string, unknown>)[key], depth + 1);
        count++;
      }
      return result;
    }
    if (typeof current === 'string' && current.length > 400) return `${current.slice(0, 400)}…`;
    return current;
  };

  return JSON.stringify(preview(value, 0), null, 2) ?? 'undefined';
}
