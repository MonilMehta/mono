'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Download, Upload } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';
import JsonViewer from '@/components/json-viewer';
import JsonCodeEditor from '@/components/tools/json-code-editor';
import { CopyButton } from '@/components/copy-button';
import { EditorView } from '@codemirror/view';
import { jsonLanguage } from '@codemirror/lang-json';
import { foldAll, unfoldAll } from '@codemirror/language';
import { openSearchPanel, gotoLine } from '@codemirror/search';
import type { ToolProps } from '@/lib/paste-routing';
import { parseJson } from '@/lib/json-utils';

const SAMPLE = '{\n  "name": "My project",\n  "enabled": true,\n  "items": [\n    { "id": 1, "label": "First item" }\n  ]\n}';
const PREVIEW_LIMIT = 1_000_000;

export default function JsonEditorTool({ initial, openTool }: ToolProps) {
  const [text, setText] = useState(initial?.text ?? '');
  const [indent, setIndent] = useState(2);
  const editor = useRef<EditorView | null>(null);
  const [checkedText, setCheckedText] = useState('');
  const [filename, setFilename] = useState(initial?.name ?? 'untitled.json');
  const [fileError, setFileError] = useState('');
  const [showTree, setShowTree] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const { isDark } = useTheme();

  useEffect(() => {
    const timer = setTimeout(() => setCheckedText(text), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const result = useMemo(() => checkedText.trim() ? parseJson(checkedText) : null, [checkedText]);
  const pending = text !== checkedText;
  const errorOffset = useMemo(() => {
    if (!result || result.ok) return undefined;
    if (result.error.line && editor.current) {
      const doc = editor.current.state.doc;
      const line = doc.line(Math.min(result.error.line, doc.lines));
      return Math.min(line.to, line.from + (result.error.column ?? 1) - 1);
    }
    if (checkedText.length > PREVIEW_LIMIT) return undefined;
    // Some engines report the unexpected token without its position.
    const cursor = jsonLanguage.parser.parse(checkedText).cursor();
    do { if (cursor.type.isError) return cursor.from; } while (cursor.next());
    return undefined;
  }, [checkedText, result]);
  const format = (indent: number) => {
    const parsed = parseJson(text);
    if (parsed.ok) setText(JSON.stringify(parsed.data, null, indent));
    else setCheckedText(text);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
          const contents = await file.text();
          setText(contents);
          setFilename(file.name);
          setFileError('');
        } catch {
          setFileError('Could not read this file. Your current text is unchanged.');
        }
      }} />
      <div className="workspace-masthead">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">JSON Editor</h1>
          <p className="mt-1 text-sm text-muted-foreground">Edit the source and inspect the live tree side by side.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="json-action" onClick={() => openTool?.('json', { text, name: filename })}>Open in formatter ↗</button>
          <button onClick={() => fileRef.current?.click()} className="gum-button inline-flex min-h-10 items-center gap-2 px-4 text-sm"><Upload size={15} /> Open</button>
          <button onClick={download} disabled={!text} className="gum-button inline-flex min-h-10 items-center gap-2 px-4 text-sm disabled:opacity-40"><Download size={15} /> Download</button>
        </div>
      </div>
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
      <div className="surface-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/35 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Braces size={16} /> {filename}</div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Indentation" value={indent} onChange={event => setIndent(Number(event.target.value))} className="json-select"><option value={2}>2 spaces</option><option value={4}>4 spaces</option></select>
            <button onClick={() => format(indent)} disabled={!text} className="gum-button px-3 py-2 text-xs disabled:opacity-40">Format</button>
            <button onClick={() => format(0)} disabled={!text} className="gum-button px-3 py-2 text-xs disabled:opacity-40">Minify</button>
            <button onClick={() => setShowTree(!showTree)} aria-pressed={showTree} className="gum-button px-3 py-2 text-xs">{showTree ? 'Hide tree' : 'Show tree'}</button>
            <CopyButton text={text} title="Copy JSON" label="Copy" className="inline-flex items-center gap-2 text-xs" />
          </div>
        </div>
        <div className={`grid ${showTree ? 'lg:grid-cols-2' : ''}`}>
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center justify-between border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span>Source</span>{!text && <button className="normal-case tracking-normal text-primary" onClick={() => setText(SAMPLE)}>Try a sample</button>}</div>
            <div className="editor-commands">
              <button onClick={() => editor.current && openSearchPanel(editor.current)}>Find / replace</button>
              <button onClick={() => editor.current && gotoLine(editor.current)}>Go to line</button>
              <button onClick={() => editor.current && foldAll(editor.current)}>Fold all</button>
              <button onClick={() => editor.current && unfoldAll(editor.current)}>Unfold all</button>
            </div>
            <div className="relative h-[calc(100dvh-320px)] min-h-[440px] resize-y overflow-hidden bg-card">
              <JsonCodeEditor editor={editor} value={text} onChange={setText} isDark={isDark} />
            </div>
          </div>
          {showTree && <div className="min-w-0 border-t border-border lg:border-l lg:border-t-0">
            <div className="border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Live tree</div>
            <div className="max-h-[calc(100dvh-260px)] min-h-[440px] overflow-auto p-5 font-mono text-sm leading-7">
              {!text.trim() ? <p className="font-sans text-sm text-muted-foreground">Your JSON will appear here as you type.</p> : pending ? <p className="font-sans text-sm text-muted-foreground">Checking JSON…</p> : !result?.ok ? <p className="font-sans text-sm text-muted-foreground">Fix the JSON to see its tree.</p> : text.length > PREVIEW_LIMIT ? <p className="font-sans text-sm text-muted-foreground">Tree preview is paused for large documents. You can still edit, format, copy, and download.</p> : <JsonViewer data={result.data} />}
            </div>
          </div>}
        </div>
        <div role="status" className={`border-t border-border px-4 py-3 text-xs ${result && !result.ok && !pending ? 'text-destructive' : 'text-muted-foreground'}`}>
          {!text.trim() ? 'Changes are not saved automatically. Download your JSON to keep it.' : pending ? 'Checking JSON…' : result?.ok ? `Valid JSON · ${text.length.toLocaleString()} characters` : result?.error.message}
          {!pending && errorOffset !== undefined && <button className="ml-2 underline" onClick={() => {
            const view = editor.current;
            if (!view) return;
            const pos = Math.min(errorOffset, view.state.doc.length);
            view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
            view.focus();
          }}>Go to error</button>}
        </div>
      </div>
    </div>
  );
}
