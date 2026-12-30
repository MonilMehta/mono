import { RollingDigits } from './rolling-digits';
import { play, still, visible } from '@/components/motion';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { EditorView } from '@codemirror/view';
import { jsonDiff } from '@/lib/json-diff';
import JsonCodeEditor from './json-code-editor';
import styles from './json-workspace.module.css';

export function useJsonDiff(enabled: boolean, left: string, write: (text: string) => void,
  editor: { current: EditorView | null }, isDark: boolean, incoming?: string) {
  const other = useRef<EditorView>(null);
  const file = useRef<HTMLInputElement>(null);
  const [right, setRight] = useState(incoming ?? '');
  useEffect(() => { if (incoming !== undefined) setRight(incoming); }, [incoming]);
  const [ignore, setIgnore] = useState(false);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(-1);
  const [result, setResult] = useState<ReturnType<typeof jsonDiff> | null>(null);

  useEffect(() => {
    setIndex(-1);
    setResult(null);
    if (!enabled || !right) return;
    const timer = setTimeout(() => setResult(jsonDiff(left, right, ignore)), 220);
    return () => clearTimeout(timer);
  }, [enabled, left, right, ignore]);

  const pulses = useRef<Animation[]>([]);
  useEffect(() => () => { pulses.current.splice(0).forEach(a => a.cancel()); }, [result, enabled]);

  function move(direction: number) {
    if (!result?.stops.length) return;
    const count = result.stops.length;
    const next = (index < 0 ? direction < 0 ? count - 1 : 0 : (index + direction + count) % count);
    setIndex(next);
    pulses.current.splice(0).forEach(a => a.cancel());
    [editor.current, other.current].forEach((cm, side) => {
      if (!cm) return;
      const line = cm.state.doc.line(Math.min(result.stops[next][side], cm.state.doc.lines));
      cm.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
      if (still() || cm.state.doc.length > 100000) return;
      const doc = cm.state.doc;
      cm.requestMeasure({
        read(view) {
          if (view.state.doc !== doc || view.state.selection.main.head !== line.from) return;
          const node = view.domAtPos(line.from).node;
          return (node instanceof Element ? node : node.parentElement)?.closest('.cm-line');
        },
        write(target) {
          if (!target || !visible(target, cm.scrollDOM)) return;
          const pulse = play(target, { backgroundColor: ['color-mix(in srgb, var(--primary) 26%, transparent)', getComputedStyle(target).backgroundColor] });
          if (pulse) pulses.current.push(pulse);
        },
      });
    });
  }

  const count = result?.changed;
  return {
    right,
    lines: result?.removed,
    toolbar: <div className={styles.toolbar}>
      <button aria-label="Previous change" title="Previous change" disabled={!count} onClick={() => move(-1)}><ChevronUp size={15}/></button>
      <button aria-label="Next change" title="Next change" disabled={!count} onClick={() => move(1)}><ChevronDown size={15}/></button>
      <small role="status">{!right ? 'Waiting for JSON' : result === null ? 'Comparing…' : !result ? 'Comparison limit reached' :
        <>{index >= 0 ? <><RollingDigits value={String(index + 1)} />/{result.stops.length} · </> : ''}{count} {count === 1 ? 'line' : 'lines'} changed
          {ignore && !result.ordered && ' · Raw lines'}</>}</small>
    </div>,
    pane: <div hidden={!enabled} className={`${styles.panel} ${styles.other}`}>
      <div className={styles.toolbar}>
        <button onClick={() => { write(right); setRight(left); }}>Swap</button>
        <button aria-pressed={ignore} onClick={() => setIgnore(!ignore)}>Ignore key order</button>
        <input hidden type="file" ref={file} accept=".json,.txt,.log,application/json,text/plain" onChange={async e => {
          const input = e.target.files?.[0];
          e.target.value = '';
          if (!input) return;
          try { setRight((await input.text()).replace(/\r\n?/g, '\n')); setError(''); }
          catch { setError('Could not read that file.'); }
        }} />
        <button className={styles.end} onClick={() => file.current?.click()}>Open file</button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.stage}>
        <JsonCodeEditor editor={other} value={right} isDark={isDark} onChange={setRight}
          label="Comparison JSON" hint="Paste JSON here to compare…" lines={result?.added} />
      </div>
    </div>,
  };
}
