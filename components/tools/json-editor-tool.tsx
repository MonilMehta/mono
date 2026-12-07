'use client';

import { useEffect, useRef, useState } from 'react';
import { Braces, Download, Upload } from 'lucide-react';
import { Highlight, themes } from 'prism-react-renderer';
import { useTheme } from '@/components/theme-provider';
import JsonViewer from '@/components/json-viewer';
import { CopyButton } from '@/components/copy-button';
import { parseJson } from '@/lib/json-utils';

const SAMPLE = '{\n  "name": "My project",\n  "enabled": true,\n  "items": [\n    { "id": 1, "label": "First item" }\n  ]\n}';
const PREVIEW_LIMIT = 1_000_000;

export default function JsonEditorTool() {
  const [text, setText] = useState('');
  const [checkedText, setCheckedText] = useState('');
  const [filename, setFilename] = useState('untitled.json');
  const [fileError, setFileError] = useState('');
  const [showTree, setShowTree] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const { isDark } = useTheme();
  const highlight = text.length <= PREVIEW_LIMIT;

  useEffect(() => {
    const timer = setTimeout(() => setCheckedText(text), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const result = checkedText.trim() ? parseJson(checkedText) : null;
  const pending = text !== checkedText;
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">JSON Editor</h1>
          <p className="mt-1 text-sm text-muted-foreground">A little space to edit, validate, and shape your JSON.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => fileRef.current?.click()} className="gum-button inline-flex min-h-10 items-center gap-2 px-4 text-sm"><Upload size={15} /> Open</button>
          <button onClick={download} disabled={!text} className="gum-button inline-flex min-h-10 items-center gap-2 px-4 text-sm disabled:opacity-40"><Download size={15} /> Download</button>
        </div>
      </div>
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
      <div className="surface-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/35 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Braces size={16} /> {filename}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => format(2)} disabled={!text} className="gum-button px-3 py-2 text-xs disabled:opacity-40">Format</button>
            <button onClick={() => format(0)} disabled={!text} className="gum-button px-3 py-2 text-xs disabled:opacity-40">Minify</button>
            <button onClick={() => setShowTree(!showTree)} aria-pressed={showTree} className="gum-button px-3 py-2 text-xs">{showTree ? 'Hide tree' : 'Show tree'}</button>
            <CopyButton text={text} title="Copy JSON" label="Copy" className="inline-flex items-center gap-2 text-xs" />
          </div>
        </div>
        <div className={`grid ${showTree ? 'lg:grid-cols-2' : ''}`}>
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center justify-between border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><label htmlFor="json-editor">Source</label>{!text && <button className="normal-case tracking-normal text-primary" onClick={() => setText(SAMPLE)}>Try a sample</button>}</div>
            <div className="relative h-[calc(100dvh-260px)] min-h-[440px] resize-y overflow-hidden bg-card">
              {highlight && <Highlight theme={isDark ? themes.vsDark : themes.vsLight} code={text + '\n'} language="json">
                {({ tokens, getLineProps, getTokenProps }) => <pre ref={highlightRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre p-5 font-mono text-sm leading-6" style={{ tabSize: 2 }}>
                  {tokens.map((line, index) => <div key={index} {...getLineProps({ line })}>{line.map((token, tokenIndex) => <span key={tokenIndex} {...getTokenProps({ token })} />)}</div>)}
                </pre>}
              </Highlight>}
            <textarea id="json-editor" value={text} wrap="off" onScroll={(event) => {
              if (highlightRef.current) {
                highlightRef.current.scrollTop = event.currentTarget.scrollTop;
                highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
              }
            }} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => {
              if (event.key !== 'Tab' || event.shiftKey) return;
              event.preventDefault();
              const editor = event.currentTarget;
              const start = editor.selectionStart;
              const end = editor.selectionEnd;
              document.execCommand('insertText', false, '  ');
              if (editor.value === text) {
                setText(text.slice(0, start) + '  ' + text.slice(end));
                requestAnimationFrame(() => editor.setSelectionRange(start + 2, start + 2));
              }
            }} spellCheck={false} placeholder={'Paste JSON here, or open a file…'} className={`absolute inset-0 h-full w-full resize-none bg-transparent p-5 font-mono text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${highlight && text ? 'text-transparent caret-foreground' : 'text-foreground'}`} style={{ tabSize: 2 }} />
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
          {!text.trim() ? 'Changes are not saved automatically. Download your JSON to keep it.' : pending ? 'Checking JSON…' : result?.ok ? 'Valid JSON' : result?.error.message}
        </div>
      </div>
    </div>
  );
}
