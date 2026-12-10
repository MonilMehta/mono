'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, FileUp } from 'lucide-react';
import { detectText, routeFile, type ToolProps } from '@/lib/paste-routing';
import { getTool, type ToolId } from '@/lib/tools-registry';
import styles from './tools/workbench.module.css';

export function PasteIntake({ openTool }: Required<Pick<ToolProps, 'openTool'>>) {
  const [text, setText] = useState('');
  const [destination, setDestination] = useState<ToolId | ''>('');
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const target = destination || detectText(text);
  const openText = useCallback((value: string) => {
    if (!value.trim()) return;
    job.current++;
    openTool(destination || detectText(value), { text: value });
  }, [destination, openTool]);

  const choose = useCallback(async (files: FileList) => {
    const id = ++job.current;
    if (files.length !== 1) { setStatus('Choose one file at a time.'); return; }
    setStatus('Reading file…');
    try {
      const { tool, input } = await routeFile(files[0]);
      if (id === job.current) openTool(input.text !== undefined && destination ? destination : tool, input);
    } catch { if (id === job.current) setStatus('This file could not be read. Try choosing it again.'); }
  }, [destination, openTool]);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (document.querySelector('[role="dialog"]')) return;
      const el = event.target;
      if (el instanceof HTMLElement && el.closest('input, textarea, [contenteditable=true]') && el.id !== 'paste-intake') return;
      const data = event.clipboardData;
      if (!data) return;
      if (data.files.length) { event.preventDefault(); void choose(data.files); }
      else if (data.getData('text/plain').trim()) {
        // Keep native editing when inserting into an existing draft.
        if (el instanceof HTMLTextAreaElement && el.value.length) return;
        event.preventDefault(); openText(data.getData('text/plain'));
      }
    }
    window.addEventListener('paste', paste);
    return () => { window.removeEventListener('paste', paste); job.current++; };
  }, [choose, openText]);

  return <section className={`${styles.intake} ${styles.pasteZone}`} data-dragging={dragging}
    onDragOver={event => { event.preventDefault(); setDragging(true); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={event => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length) void choose(event.dataTransfer.files); else openText(event.dataTransfer.getData('text/plain')); }}>
    <div className={styles.pasteIntro}>
      <h1>{dragging ? 'Drop it here.' : 'Paste anything here.'}</h1>
      <p>Paste text or drop a file. Mono opens the tool that fits.</p>
      <div className={styles.actions}><button className={styles.choose} onClick={() => filePicker.current?.click()}><FileUp size={16} /> Choose a file</button>
        <button className={styles.sample} onClick={() => openTool('json', { text: '[{"route":"/tasks","status":200},{"route":"/notes","status":201}]' })}>Try JSON <ArrowRight size={14} /></button>
      </div>
      <input ref={filePicker} hidden type="file" aria-label="Open a file in Pasteboard" onChange={event => { if (event.target.files?.length) void choose(event.target.files); event.target.value = ''; }} />
      {status && <p role="status">{status}</p>}
    </div>
    <div className={styles.pastePaper}>
      <div className={styles.pasteControls}>
        <label htmlFor="paste-intake">Clipboard input</label>
        <select aria-label="Text destination" value={destination} onChange={event => setDestination(event.target.value as ToolId | '')}>
          <option value="">Auto-detect</option>
          {(['json', 'json-editor', 'markdown', 'csv', 'url', 'curl', 'log', 'svg'] as const).map(id => <option key={id} value={id}>{getTool(id)?.label}</option>)}
        </select>
      </div>
      <textarea id="paste-intake" spellCheck={false} placeholder="Paste JSON, a URL, a cURL command, or a note…" value={text} onChange={event => setText(event.target.value)}
        onKeyDown={event => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') openText(text); }} />
      <button disabled={!text.trim()} onClick={() => openText(text)}>{text.trim() ? `Open in ${getTool(target)?.label}` : 'Waiting for input'}<ArrowRight size={15} /></button>
    </div>
  </section>;
}
