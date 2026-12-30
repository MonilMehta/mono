'use client';
import { play, still, visible } from '@/components/motion';

import { useEffect, useRef, type RefObject } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import { Decoration, EditorView, keymap, highlightActiveLine, highlightActiveLineGutter, lineNumbers, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { tags } from '@lezer/highlight';
import { HighlightStyle, foldGutter, foldKeymap, syntaxHighlighting } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { json } from '@codemirror/lang-json';

const jsonColors = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--chart-1)' },
  { tag: tags.string, color: 'light-dark(#406448, var(--chart-4))' },
  { tag: tags.number, color: 'light-dark(#815927, var(--chart-2))' },
  { tag: [tags.bool, tags.null], color: 'light-dark(#9d4634, var(--chart-3))' },
]);

type Props = {
  formatted?: RefObject<string | null>;
  value: string;
  onChange: (value: string, pasted: boolean) => void;
  onCursor?: (offset: number) => void;
  isDark: boolean;
  editor: RefObject<EditorView | null>;
  hint?: string;
  label?: string;
  lines?: number[];
};

export default function JsonCodeEditor({ formatted, value, onChange, onCursor, isDark, editor, hint, lines, label }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onChange, onCursor });
  const marks = useRef(new Compartment());
  const theme = useRef(new Compartment());
  handlers.current = { onChange, onCursor };

  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          search({ top: true }), highlightActiveLine(), highlightActiveLineGutter(), lineNumbers(), foldGutter(), history(), json(), syntaxHighlighting(jsonColors),
          keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
          placeholder(hint ?? 'Paste JSON here, or open a file…'),
          EditorView.contentAttributes.of({ 'aria-label': label ?? 'Source JSON', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) handlers.current.onChange(update.state.doc.toString(), update.transactions.some(t => t.isUserEvent('input.paste')));
            if (update.selectionSet || update.docChanged) handlers.current.onCursor?.(update.state.selection.main.head);
          }),
          marks.current.of([]),
          theme.current.of(EditorView.theme({}, { dark: isDark })),
          EditorView.theme({
            '&': { height: '100%', fontSize: '14px', backgroundColor: 'transparent' },
            '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--font-mono), monospace', lineHeight: '24px' },
            '.cm-content': { padding: '20px 0', caretColor: 'var(--foreground)' },
            '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--muted-foreground)', border: 'none' },
            '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--secondary) 48%, transparent)' },
            '&.cm-focused': { outline: 'none' },
            '.cm-foldPlaceholder': { color: 'var(--foreground)', backgroundColor: 'var(--secondary)', border: 'none' },
          }),
        ],
      }),
    });
    editor.current = view;
    // A first paste can come straight from the sidebar or the new document button.
    function pasteIntoEmptyDocument(event: ClipboardEvent) {
      if (event.defaultPrevented || view.state.doc.length || view.dom.closest('[hidden], [inert]')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      const text = event.clipboardData?.getData('text/plain');
      if (!text) return;
      event.preventDefault();
      view.dispatch({ ...view.state.replaceSelection(text), userEvent: 'input.paste' });
      view.focus();
    }
    window.addEventListener('paste', pasteIntoEmptyDocument);
    return () => {
      window.removeEventListener('paste', pasteIntoEmptyDocument);
      editor.current = null;
      view.destroy();
    };
    // The document and theme are synchronized separately to preserve editor history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: isolateHistory.of('full'),
        selection: { anchor: 0 }, scrollIntoView: true,
      });
      if (!formatted || formatted.current !== value) return;
      formatted.current = null;
      if (still()) return;
      const animations: Animation[] = [];
      const frame = requestAnimationFrame(() => {
        if (still()) return;
        for (const line of view.contentDOM.querySelectorAll('.cm-line')) {
          if (!visible(line, view.scrollDOM)) continue;
          const spaces = line.textContent?.match(/^ */)?.[0].length ?? 0;
          const animation = play(line, spaces ? { transform: [`translateX(-${spaces}ch)`, 'none'] } : { opacity: [.65, 1] },
            { duration: 200, delay: Math.min(100, animations.length * 9) });
          if (animation) animations.push(animation);
          if (animations.length === 60) break;
        }
      });
      return () => { cancelAnimationFrame(frame); animations.forEach(a => a.cancel()); };
    }
  }, [value, formatted]);

  useEffect(() => {
    editor.current?.dispatch({ effects: theme.current.reconfigure(EditorView.theme({}, { dark: isDark })) });
  }, [isDark]);

  useEffect(() => {
    const cm = editor.current;
    if (!cm) return;
    const tint = Decoration.line({ class: 'cm-changed' });
    const ranges = (lines ?? []).filter(n => n <= cm.state.doc.lines).map(n => tint.range(cm.state.doc.line(n).from));
    cm.dispatch({ effects: marks.current.reconfigure(EditorView.decorations.of(Decoration.set(ranges))) });
  }, [editor, lines]);

  return <div ref={container} className="h-full w-full" />;
}
