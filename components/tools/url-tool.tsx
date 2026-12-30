'use client';
import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';
import { useOutputAction } from './scramble';

import { ChoiceGroup } from '@/components/choice-group';
import { SplitPanes } from '@/components/bubble';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { useMemo, useState } from 'react';
import { Link, QrCode } from 'lucide-react';
import { ToolCard, ToolTextarea, ToolBar, EmptyState, ToolChip } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import { parseAddress } from '@/lib/encoding';

type Mode = 'encode' | 'decode' | 'parse';

export default function UrlTool({ initial, openTool }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'url', input);
  const [mode, setMode] = useState<Mode>(/^\s*https?:\/\//i.test(initial?.text ?? '') ? 'parse' : 'decode');

  const { output, error, parsed } = useMemo(() => {
    if (!input || (mode === 'parse' && !input.trim())) return { output: '', error: '', parsed: null };
    try {
      if (mode === 'encode') {
        return { output: encodeURIComponent(input), error: '', parsed: null };
      }
      if (mode === 'decode') {
        return { output: decodeURIComponent(input.replace(/\+/g, ' ')), error: '', parsed: null };
      }
      const parsed = parseAddress(input);
      const { origin, pathname, params, hash } = parsed;
      return {
        output: JSON.stringify({ origin, pathname, params, hash: hash || undefined }, null, 2),
        error: '',
        parsed,
      };
    } catch {
      return { output: '', error: mode === 'parse' ? 'Invalid URL' : 'Invalid encoded string', parsed: null };
    }
  }, [input, mode]);

  const { trigger, capture, action, consume } = useOutputAction();
  const pane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = pane.current;
    if (!consume() || !box || !parsed || input.length > 2048 || still() || !visible(box)) return;
    const address = document.createElement('div');
    address.ariaHidden = 'true';
    address.className = 'absolute inset-x-5 top-5 overflow-hidden whitespace-nowrap pointer-events-none select-none text-sm font-mono';
    address.textContent = input.trim();
    address.style.top = box.scrollTop + parseFloat(getComputedStyle(box).paddingTop) + 'px';
    box.prepend(address);
    const intro = play(address, { opacity: [1, 1, 0] }, { duration: 210, easing: 'linear' });
    const animations = [intro];
    for (const label of box.querySelectorAll('p:not([data-part])')) {
      if (visible(label, box)) animations.push(play(label, { opacity: [0, 1] }, { delay: 180, duration: 220 }));
    }
    const top = address.getBoundingClientRect().top;
    let index = 0;
    for (const node of box.querySelectorAll<HTMLElement>('[data-part]')) {
      if (!visible(node, box)) continue;
      const y = top - node.getBoundingClientRect().top;
      animations.push(play(node, { opacity: [0, 1], transform: [`translateY(${y}px)`, 'none'] },
        { duration: 260, delay: 140 + Math.min(index++, 4) * 20 }));
    }
    if (intro) intro.onfinish = intro.oncancel = () => address.remove();
    else address.remove();
    return () => { address.remove(); animations.forEach(a => a?.cancel()); };
  }, [action, parsed]);

  return (
    <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ToolCard minHeight="min-h-[400px]">
        <ChoiceGroup aria-label="URL mode" className="flex gap-1.5 px-4 pt-4 pb-0 flex-wrap">
          {(['decode', 'encode', 'parse'] as const).map((m) => (
            <ToolChip key={m} active={mode === m} onClick={() => { trigger(); setMode(m); }} className="capitalize">
              {m}
            </ToolChip>
          ))}
        </ChoiceGroup>
        <div className="contents" onInputCapture={capture}><ToolTextarea
          value={input}
          onChange={setInput}
          placeholder={
            mode === 'parse'
              ? 'https://api.example.com/users?id=123&filter=active'
              : mode === 'decode'
                ? 'Hello%20World%21'
                : 'Hello World!'
          }
        /></div>
        <ToolBar>
          <span className={`text-xs ${error ? 'text-destructive' : 'text-muted-foreground'}`}>{error || 'Ready'}</span>
          {parsed && <button onClick={() => openTool?.('qr', { text: parsed.href })} className="flex items-center gap-1.5 text-xs font-medium text-primary"><QrCode size={15} />Create QR code</button>}
        </ToolBar>
      </ToolCard>

      <ToolCard minHeight="min-h-[400px]">
        <div className="px-5 pt-4 pb-0 flex justify-between items-center">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {mode === 'parse' ? 'Parsed URL' : 'Output'}
          </span>
          {output && <CopyButton text={output} size={14} />}
        </div>
        {parsed ? (
          <div ref={pane} className="relative p-5 space-y-4 overflow-auto flex-1">
            <Field label="Origin" value={parsed.origin} />
            <Field label="Path" value={parsed.pathname} />
            {parsed.hash && <Field label="Fragment" value={parsed.hash} />}
            <div>
              <p className="text-xs text-muted-foreground mb-2">Query params</p>
              {Object.keys(parsed.params).length === 0 ? (
                <p className="text-xs text-muted-foreground">None</p>
              ) : (
                Object.entries(parsed.params).map(([k, v]) => [v].flat().map((value, index) => (
                  <div data-part key={index} className="flex gap-2 text-xs font-mono py-1.5 border-b border-border/30 break-all">
                    <span className="text-primary font-medium">{k}</span>
                    <span className="text-muted-foreground">=</span>
                    <span>{value}</span>
                  </div>
                )))
              )}
            </div>
          </div>
        ) : output ? (
          <pre className="flex-1 px-5 py-4 text-sm font-mono whitespace-pre-wrap break-all overflow-auto text-foreground/85 leading-7">
            {output}
          </pre>
        ) : (
          <EmptyState
            icon={Link}
            title="No result yet"
            description={
              mode === 'parse'
                ? 'Paste a full URL to break it into origin, path, and params.'
                : mode === 'decode'
                  ? 'Paste an encoded string to decode it.'
                  : 'Type text to URL-encode it.'
            }
          />
        )}
      </ToolCard>
    </SplitPanes>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 break-all">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p data-part className="text-sm font-mono">{value}</p>
      </div>
      <CopyButton text={value} size={14} title={`Copy ${label.toLowerCase()}`} />
    </div>
  );
}
