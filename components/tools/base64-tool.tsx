'use client';
import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';
import { useOutputAction, scramble } from './scramble';

import { ChoiceGroup } from '@/components/choice-group';
import { SplitPanes } from '@/components/bubble';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { Activity, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Binary, KeyRound, RefreshCw } from 'lucide-react';
import { ToolCard, ToolTextarea, ToolBar, EmptyState, ToolChip } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import { decodeBase64, encodeBase64, uuidV4 } from '@/lib/encoding';
import { isJwtText } from '@/lib/paste-routing';
import JsonViewer from '@/components/json-viewer';

type WorkspaceTab = 'base64' | 'jwt' | 'uuid';
type Base64Mode = 'encode' | 'decode';

const TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'base64', label: 'Base64' },
  { id: 'jwt', label: 'JWT' },
  { id: 'uuid', label: 'UUID' },
];

export default function Base64Tool({ initial }: ToolProps) {
  const requested = useSearchParams().get('tool');
  const jwtInput = isJwtText(initial?.text ?? '');
  const start = jwtInput || requested === 'jwt' ? 'jwt' : requested === 'uuid' ? 'uuid' : 'base64';
  const [tab, setTab] = useState<WorkspaceTab>(start);
  useEffect(() => { setTab(start); }, [start]);

  return (
    <div className="w-full space-y-4">
      <ChoiceGroup aria-label="Encoding tool" className="flex w-fit flex-wrap gap-1 rounded-xl border border-border/40 bg-secondary/50 p-1">
        {TABS.map((item) => (
          <ToolChip key={item.id} active={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </ToolChip>
        ))}
      </ChoiceGroup>
      <Activity mode={tab === 'base64' ? 'visible' : 'hidden'}><Base64Panel initial={jwtInput ? undefined : initial} /></Activity>
      <Activity mode={tab === 'jwt' ? 'visible' : 'hidden'}><JwtPanel initial={jwtInput ? initial : undefined} /></Activity>
      <Activity mode={tab === 'uuid' ? 'visible' : 'hidden'}><UuidPanel /></Activity>
    </div>
  );
}

function Base64Panel({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'base64', input);
  const [mode, setMode] = useState<Base64Mode>('decode');
  const { trigger, capture, action, consume } = useOutputAction();
  const pane = useRef<HTMLPreElement>(null);
  const [urlSafe, setUrlSafe] = useState(false);

  const { output, error } = useMemo(() => {
    if (!input) return { output: '', error: '' };
    try {
      const output = mode === 'encode' ? encodeBase64(input, urlSafe) : decodeBase64(input, urlSafe);
      return { output, error: '' };
    } catch {
      return { output: '', error: 'Enter valid Base64 containing UTF-8 text.' };
    }
  }, [input, mode, urlSafe]);

  useLayoutEffect(() => {
    if (consume() && pane.current) return scramble(pane.current, output);
  }, [action, output]);

  return (
    <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ToolCard minHeight="min-h-[400px]">
        <ChoiceGroup aria-label="Base64 mode" className="flex gap-1.5 px-4 pt-4 pb-0">
          {(['decode', 'encode'] as const).map((item) => (
            <ToolChip key={item} active={mode === item} onClick={() => { trigger(); setMode(item); }} className="capitalize">
              {item}
            </ToolChip>
          ))}
          <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={urlSafe} onChange={(event) => setUrlSafe(event.target.checked)} className="rounded" />
            URL-safe
          </label>
        </ChoiceGroup>
        <div className="contents" onInputCapture={capture}><ToolTextarea value={input} onChange={setInput} placeholder={mode === 'decode' ? 'Paste Base64 string...' : 'Text to encode...'} /></div>
        <ToolBar>
          <span className={`text-xs ${error ? 'text-destructive' : 'text-muted-foreground'}`}>{error || `${input.length} chars`}</span>
        </ToolBar>
      </ToolCard>

      <ToolCard className="relative" minHeight="min-h-[400px]">
        <div className="flex items-center justify-between px-5 pt-4 pb-0">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Output</span>
          {output && <CopyButton text={output} size={14} />}
        </div>
        {output ? (
          <pre ref={pane} className="flex-1 px-5 py-4 text-sm font-mono whitespace-pre-wrap break-all overflow-auto text-foreground/85 leading-7">{output}</pre>
        ) : (
          <EmptyState icon={Binary} title="No output yet" description={mode === 'decode' ? 'Paste Base64 on the left to decode it.' : 'Type text on the left to encode it.'} />
        )}
      </ToolCard>
    </SplitPanes>
  );
}

function parseJwt(token: string) {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3) return { error: 'JWT must have 3 parts (header.payload.signature)' };
  try {
    return {
      header: JSON.parse(decodeBase64(parts[0], true)),
      payload: JSON.parse(decodeBase64(parts[1], true)),
      signature: parts[2],
    };
  } catch {
    return { error: 'Failed to decode JWT — invalid base64 or JSON' };
  }
}

function JwtPanel({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'base64', input);
  const result = useMemo(() => (input.trim() ? parseJwt(input) : null), [input]);
  const { capture, action, consume } = useOutputAction();
  const cards = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!consume() || !result || 'error' in result || input.length > 16000 || still()) return;
    const animations = Array.from(cards.current!.children).slice(-3).map((node, i) =>
      visible(node) ? play(node, { clipPath: ['inset(0 0 100%)', 'inset(0)'] }, { duration: 270, delay: i * 70 }) : undefined);
    return () => animations.forEach(a => a?.cancel());
  }, [action, result]);
  const exp = result?.payload?.exp;
  const [now, setNow] = useState(Date.now);
  const expires = typeof exp === 'number' ? new Date(exp * 1000) : null;
  const untilExpiry = expires ? expires.getTime() - now : NaN;
  useEffect(() => {
    if (!(untilExpiry > 0)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(0, exp * 1000 - Date.now()), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [exp, untilExpiry]);

  return (
    <div onInputCapture={capture} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ToolCard minHeight="min-h-[500px]">
        <ToolTextarea value={input} onChange={setInput} placeholder="Paste JWT token (eyJhbGciOiJIUzI1NiIs...)" />
        <ToolBar>
          <span className="text-xs text-muted-foreground">
            {result && 'error' in result ? <span className="flex items-center gap-1 text-destructive"><AlertCircle size={14} /> {result.error}</span> : result ? <span className="text-accent">Decoded · 3 parts</span> : 'Paste a Bearer token from DevTools or API logs'}
          </span>
          {input && <button onClick={() => setInput('')} className="text-xs text-muted-foreground hover:text-foreground">Clear</button>}
        </ToolBar>
      </ToolCard>

      <div ref={cards} className="space-y-4">
        {result && 'error' in result ? (
          <ToolCard className="p-6"><p className="text-sm text-destructive">{result.error}</p></ToolCard>
        ) : result && 'header' in result ? (
          <>
            {expires && Number.isFinite(untilExpiry) && <div className={`rounded-2xl px-4 py-3 text-xs font-medium ${untilExpiry <= 0 ? 'bg-destructive/10 text-destructive' : 'bg-accent/10 text-accent'}`}>{untilExpiry <= 0 ? 'Expired' : 'Expires'} · {expires.toLocaleString()} · Signature unverified</div>}
            <ToolCard className="p-6">
              <div className="flex items-center justify-between mb-3"><h3 className="text-sm font-semibold">Header</h3><CopyButton text={JSON.stringify(result.header, null, 2)} size={14} /></div>
              <JsonViewer data={result.header} expandMode="all" />
            </ToolCard>
            <ToolCard className="p-6">
              <div className="flex items-center justify-between mb-3"><h3 className="text-sm font-semibold">Payload</h3><CopyButton text={JSON.stringify(result.payload, null, 2)} size={14} /></div>
              <JsonViewer data={result.payload} expandMode="all" />
            </ToolCard>
            <ToolCard className="p-4">
              <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Signature (not verified)</span><CopyButton text={result.signature} size={14} /></div>
              <p className="mt-2 break-all text-xs font-mono text-muted-foreground">{result.signature}</p>
            </ToolCard>
          </>
        ) : (
          <ToolCard className="min-h-[500px]"><EmptyState icon={KeyRound} title="Waiting for a token" description="Paste a JWT on the left to decode its header and payload." /></ToolCard>
        )}
      </div>
    </div>
  );
}

function UuidPanel() {
  const [uuids, setUuids] = useState<string[]>(() => [uuidV4()]);
  const [count, setCount] = useState('1');
  const amount = Number(count);
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= 50;
  const regenerate = () => setUuids(Array.from({ length: amount }, () => uuidV4()));

  return (
    <div className="max-w-2xl space-y-4">
      <ToolCard>
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="uuid-count" className="text-sm text-muted-foreground">Count</label>
            <input
              id="uuid-count"
              type="number"
              aria-invalid={!valid}
              min={1}
              max={50}
              value={count}
              onChange={(event) => {
                const value = event.target.value;
                const next = Number(value);
                setCount(value);
                if (Number.isInteger(next) && next >= 1 && next <= 50) {
                  setUuids(Array.from({ length: next }, (_, i) => uuids[i] ?? uuidV4()));
                }
              }}
              className="w-20 px-3 py-1.5 rounded-lg bg-secondary text-sm font-mono focus:outline-none"
            />
            <button disabled={!valid} onClick={regenerate} className="disabled:opacity-50 flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-medium hover:opacity-90"><RefreshCw size={14} /> Generate</button>
          </div>
          <div className="space-y-2">
            {!valid ? <p role="alert" className="text-sm text-destructive">Enter a whole number from 1 to 50.</p> : uuids.map((uuid, index) => <div key={`${uuid}-${index}`} className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-secondary/50 font-mono text-sm"><span className="break-all">{uuid}</span><CopyButton text={uuid} size={14} /></div>)}
          </div>
        </div>
        <ToolBar>
          <span className="text-xs text-muted-foreground">UUID v4 · cryptographically random</span>
          {valid && uuids.length > 1 && <CopyButton text={uuids.join('\n')} size={14} title="Copy all" />}
        </ToolBar>
      </ToolCard>
    </div>
  );
}
