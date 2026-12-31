'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { EditorView } from '@codemirror/view';
import { jsonLanguage } from '@codemirror/lang-json';
import { CopyButton } from '@/components/copy-button';
import type { ParseError } from '@/lib/json-utils';
import styles from './json-workspace.module.css';

export const PREVIEW_LIMIT = 1_000_000;

export function jumpToError(view: EditorView, error: ParseError) {
  const doc = view.state.doc;
  let offset = error.position ?? 0;
  if (error.line) {
    const line = doc.line(Math.max(1, Math.min(error.line, doc.lines)));
    offset = Math.min(line.to, line.from + (error.column ?? 1) - 1);
  } else if (error.position === undefined && doc.length <= PREVIEW_LIMIT) {
    const cursor = jsonLanguage.parser.parse(doc.toString()).cursor();
    do { if (cursor.type.isError) { offset = cursor.from; break; } } while (cursor.next());
  }
  offset = Math.min(offset, doc.length);
  view.dispatch({ selection: { anchor: offset }, effects: EditorView.scrollIntoView(offset, { y: 'center' }) });
  view.focus();
}

type Props = {
  children: React.ReactNode;
  text: string;
  filename: string;
  onOpen: (text: string, name: string) => void;
};

export function JsonHeader({ children, text, filename, onOpen }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
    link.download = filename.replace(/(?:\.txt|\.log|\.json)?$/i, '.json');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return <>
    <header className={styles.header} data-tool-header>
      <h1>JSON</h1>
      {children}
      <input hidden ref={fileRef} type="file" accept=".json,.txt,.log,application/json,text/plain" onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try { onOpen(await file.text(), file.name); setError(''); }
        catch { setError('Could not read that file. Your text is unchanged.'); }
      }} />
      <button onClick={() => fileRef.current?.click()} title="Open JSON file" aria-label="Open JSON file"><Upload size={15}/><span>Open</span></button>
      <button onClick={download} title="Download JSON" aria-label="Download JSON" disabled={!text}><Download size={15}/><span>Download</span></button>
      {text && <CopyButton text={text} title="Copy JSON" label="Copy" />}
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </>;
}
