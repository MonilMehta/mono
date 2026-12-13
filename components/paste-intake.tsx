'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Plus, X } from 'lucide-react';
import { detectText, routeFile, type ToolProps } from '@/lib/paste-routing';
import { getTool, type ToolId } from '@/lib/tools-registry';
import styles from './tools/workbench.module.css';

export function PasteIntake({ openTool }: Required<Pick<ToolProps, 'openTool'>>) {
  const [text, setText] = useState('');
  const [destination, setDestination] = useState<ToolId | ''>('');
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const target = destination || detectText(text);
  const label = getTool(target)?.label;
  const hasText = !!text.trim();
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = element.scrollHeight + 'px';
  }, [text]);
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
        if (el instanceof HTMLTextAreaElement && el.value && el.selectionEnd - el.selectionStart < el.value.length) return;
        event.preventDefault(); openText(data.getData('text/plain'));
      }
    }
    window.addEventListener('paste', paste);
    return () => { window.removeEventListener('paste', paste); job.current++; };
  }, [choose, openText]);

  return <section className={styles.pasteZone} data-dragging={dragging}
    onDragOver={event => { event.preventDefault(); setDragging(true); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={event => {
      event.preventDefault();
      setDragging(false);
      if (event.dataTransfer.files.length) void choose(event.dataTransfer.files);
      else openText(event.dataTransfer.getData('text/plain'));
    }}>
    <h1>Toolbox</h1>
    <div className={styles.composer}>
      <textarea id="paste-intake" ref={field} rows={1} aria-label="Paste anything" spellCheck={false}
        placeholder="Paste anything or drop a file…" value={text}
        onChange={event => { setText(event.target.value); setStatus(''); }}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          openText(text);
        }} />
      <div className={styles.pasteControls}>
        <input ref={filePicker} hidden type="file" aria-label="Open a file in Toolbox" onChange={event => {
          if (event.target.files?.length) void choose(event.target.files);
          event.target.value = '';
        }} />
        <button aria-label="Choose a file" title="Choose a file" onClick={() => filePicker.current?.click()}><Plus size={20}/></button>
        <label title="Choose a tool for text">
          <span>{destination || hasText ? label : 'Auto-detect'}</span><ChevronDown size={14} />
          <select aria-label="Text destination" value={destination} onChange={event => setDestination(event.target.value as ToolId | '')}>
            <option value="">Auto-detect</option>
            {(['json','json-editor','markdown','text','qr','csv','url','curl','log','svg','timestamp','base64'] as const)
              .map(id => <option key={id} value={id}>{getTool(id)?.label}</option>)}
          </select>
        </label>
        {text && <button aria-label="Clear input" onClick={() => { setText(''); field.current?.focus(); }}><X size={16}/></button>}
        <button disabled={!hasText} aria-label={hasText ? `Open in ${label}` : 'Open matching tool'} title="Open (Enter)" onClick={() => openText(text)}>
          <ArrowUp size={20} />
        </button>
      </div>
      {dragging && <div className={styles.dropHint}>Drop to open in Mono</div>}
    </div>
    <div className={styles.pasteHint} role="status">
      {status || (hasText && 'Enter to open · Shift + Enter for a new line')}
    </div>
  </section>;
}
