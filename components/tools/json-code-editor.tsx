'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, highlightActiveLine, highlightActiveLineGutter, lineNumbers, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { defaultHighlightStyle, foldGutter, foldKeymap, syntaxHighlighting } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { json } from '@codemirror/lang-json';

export default function JsonCodeEditor({ value, onChange, isDark, editor }: { value: string; onChange: (value: string) => void; isDark: boolean; editor: RefObject<EditorView | null> }) {
  const container = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const theme = useRef(new Compartment());
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          search({ top: true }), highlightActiveLine(), highlightActiveLineGutter(), lineNumbers(), foldGutter(), history(), json(), syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
          placeholder('Paste JSON here, or open a file…'),
          EditorView.contentAttributes.of({ 'aria-label': 'Source JSON', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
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
    return () => { editor.current = null; view.destroy(); };
    // The document and theme are synchronized separately to preserve editor history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    editor.current?.dispatch({ effects: theme.current.reconfigure(EditorView.theme({}, { dark: isDark })) });
  }, [isDark]);

  return <div ref={container} className="h-full w-full" />;
}
