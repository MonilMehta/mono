'use client';

import { ChoiceGroup } from '@/components/choice-group';
import { SplitPanes, PaneTransitions } from '@/components/bubble';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { play, visible } from '@/components/motion';
import { openFromTop } from '@/components/split-flap';
import { useLayoutEffect, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Code2, LoaderCircle, Play, Square, Terminal } from 'lucide-react';
import { CodeHighlight } from '@/components/code-highlight';
import { CopyButton } from '@/components/copy-button';
import { EmptyState, ToolBar, ToolCard, ToolChip, ToolTextarea } from '@/components/tool-card';
import {
  curlToAxios,
  curlToBrowserRequest,
  curlToFetch,
  curlToPython,
  curlToReactQuery,
  curlToRnFetch,
  curlToUndici,
  parseCurl,
  type ParsedCurl,
} from '@/lib/curl-parser';

type Mode = 'convert' | 'client';
type ResponseView = 'body' | 'headers';
type Target = 'fetch' | 'axios' | 'python' | 'undici' | 'react-query' | 'react-mutation' | 'rn';
type ClientResponse = {
  status: number;
  statusText: string;
  elapsed: number;
  size: number;
  body: string;
  headers: [string, string][];
};

const TARGETS: { id: Target; label: string }[] = [
  { id: 'fetch', label: 'fetch' },
  { id: 'axios', label: 'Axios' },
  { id: 'python', label: 'Python' },
  { id: 'undici', label: 'undici' },
  { id: 'react-query', label: 'React Query' },
  { id: 'react-mutation', label: 'RQ Mutation' },
  { id: 'rn', label: 'RN / Expo' },
];

function convertCurl(parsed: ParsedCurl, target: Target) {
  switch (target) {
    case 'fetch': return curlToFetch(parsed);
    case 'axios': return curlToAxios(parsed);
    case 'python': return curlToPython(parsed);
    case 'undici': return curlToUndici(parsed);
    case 'react-query': return curlToReactQuery(parsed, 'query');
    case 'react-mutation': return curlToReactQuery(parsed, 'mutation');
    case 'rn': return curlToRnFetch(parsed);
  }
}

export default function CurlTool({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'curl', input);
  const navigated = useContext(PaneTransitions);
  const [selected, setMode] = useState<Mode>();
  const mode = selected ?? 'convert';
  const [target, setTarget] = useState<Target>('fetch');
  const [sending, setSending] = useState(false);
  const [clientError, setClientError] = useState('');
  const [clientResponse, setClientResponse] = useState<ClientResponse | null>(null);
  const [responseView, setResponseView] = useState<ResponseView>('body');
  const header = useRef<HTMLHeadingElement>(null);
  const flight = useRef<((failed?: boolean) => void) | undefined>(undefined);
  useLayoutEffect(() => () => flight.current?.(), [mode, input]);
  useLayoutEffect(() => {
    if (!clientResponse || clientResponse.body.length > 32000) return;
    const title = header.current;
    const status = openFromTop(title?.nextElementSibling ?? null);
    const body = openFromTop(title?.parentElement?.parentElement?.nextElementSibling ?? null, 65);
    return () => { status?.cancel(); body?.cancel(); };
  }, [clientResponse]);

  function launch(button: HTMLButtonElement) {
    flight.current?.();
    const target = header.current;
    if (input.length > 32000 || !visible(button) || !visible(target)) return;
    const from = button.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const stacked = to.top > from.bottom;
    const x = stacked ? from.left + from.width / 2 : from.right;
    const y = stacked ? from.bottom : from.top + from.height / 2;
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    dot.className = 'fixed z-50 pointer-events-none rounded-full size-2 bg-primary';
    dot.style.left = x - 4 + 'px';
    dot.style.top = y - 4 + 'px';
    document.body.append(dot);
    const gap = stacked ? 'translateY(26px)' : 'translateX(30px)';
    const end = `translate(${stacked ? 0 : to.left - x}px,${to.top + to.height / 2 - y}px)`;
    const animation = play(dot, [
      { opacity: 0, transform: 'none' },
      { opacity: 1, transform: gap, offset: .35 },
      { opacity: 0, transform: end },
    ], { duration: 420, easing: 'ease-in-out' });
    if (!animation) return dot.remove();
    animation.onfinish = animation.oncancel = () => dot.remove();
    flight.current = failed => {
      if (!failed || animation.playState !== 'running') {
        animation.cancel();
        dot.remove();
        return;
      }
      const effect = animation.effect as KeyframeEffect;
      effect.setKeyframes([{ transform: gap, opacity: 1 }, { transform: gap, opacity: 0 }]);
      effect.updateTiming({ duration: 100 });
      animation.currentTime = 0;
    };
  }

  const requestControllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestControllerRef.current?.abort(), []);

  const parsedResult = useMemo(() => {
    if (!input.trim()) return { parsed: null, error: null as string | null };
    try {
      return { parsed: parseCurl(input), error: null };
    } catch (error) {
      return { parsed: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [input]);

  const conversion = useMemo(() => {
    if (!parsedResult.parsed) return { text: '', error: parsedResult.error };
    return { text: convertCurl(parsedResult.parsed, target), error: null };
  }, [parsedResult, target]);

  const browserRequest = useMemo(() => {
    if (!parsedResult.parsed) return { request: null, error: parsedResult.error };
    try {
      return { request: curlToBrowserRequest(parsedResult.parsed), error: null };
    } catch (error) {
      return { request: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [parsedResult]);

  function updateInput(value: string) {
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    setSending(false);
    setInput(value);
    setClientError('');
    setClientResponse(null);
  }

  async function sendRequest(button: HTMLButtonElement) {
    if (!browserRequest.request || sending) return;
    launch(button);
    setSending(true);
    setClientError('');
    setClientResponse(null);
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const startedAt = performance.now();

    try {
      const response = await fetch(browserRequest.request.url, { ...browserRequest.request.init, signal: controller.signal });
      const rawBody = await response.text();
      controller.signal.throwIfAborted();
      let body = rawBody;
      try {
        body = JSON.stringify(JSON.parse(rawBody), null, 2);
      } catch {
        // Keep non-JSON responses as text.
      }
      setClientResponse({
        status: response.status,
        statusText: response.statusText,
        elapsed: Math.round(performance.now() - startedAt),
        size: new Blob([rawBody]).size,
        body,
        headers: Array.from(response.headers.entries()),
      });
    } catch (error) {
      if (controller !== requestControllerRef.current) return;
      flight.current?.(!controller.signal.aborted);
      if (controller.signal.aborted) {
        setClientError('Request cancelled.');
      } else {
        const message = error instanceof Error ? error.message : 'Request failed.';
        setClientError(message === 'Failed to fetch'
          ? 'Request blocked or unreachable. The API may not allow browser requests (CORS).'
          : message);
      }
    } finally {
      if (controller === requestControllerRef.current) {
        requestControllerRef.current = null;
        setSending(false);
      }
    }
  }

  return (
    <div className="w-full">
      <header className="workspace-masthead">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.035em] text-foreground">cURL</h1>
          <p className="mt-1 text-[16px] text-foreground/78">Convert commands or run API requests directly in your browser.</p>
        </div>
        <ChoiceGroup aria-label="cURL mode" className="flex gap-1 rounded-[4px] border border-border bg-card p-1">
          <ToolChip active={mode === 'convert'} onClick={() => setMode('convert')} className="flex items-center gap-2">
            <Code2 size={14} /> Convert
          </ToolChip>
          <ToolChip active={mode === 'client'} onClick={() => setMode('client')} className="flex items-center gap-2">
            <Activity size={14} /> API Client
          </ToolChip>
        </ChoiceGroup>
      </header>

      <PaneTransitions value={navigated || !!selected}>
        {mode === 'convert' ? (
        <Converter input={input} onInput={updateInput} target={target} onTarget={setTarget} text={conversion.text} error={conversion.error} />
      ) : (
        <SplitPanes className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <ToolCard minHeight="min-h-[560px]">
            <div className="border-b border-border px-5 py-4">
              <h3 className="text-[15px] font-bold">Request</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">Paste a cURL command, then send it as a browser request.</p>
            </div>
            <ToolTextarea
              value={input}
              onChange={updateInput}
              placeholder={'curl \'https://api.example.com/users\' \\\n  -H \'Accept: application/json\''}
              className="min-h-[330px]"
            />
            <div className="border-t border-border px-5 py-4">
              {browserRequest.error ? (
                <p className="font-mono text-[12px] text-destructive">{browserRequest.error}</p>
              ) : parsedResult.parsed ? (
                <RequestSummary parsed={parsedResult.parsed} omittedHeaders={browserRequest.request?.omittedHeaders ?? []} />
              ) : (
                <p className="text-[12px] text-muted-foreground">Waiting for a cURL command.</p>
              )}
            </div>
            <ToolBar>
              <span className="text-[11px] text-muted-foreground">Requests follow browser CORS rules.</span>
              {sending ? (
                <button onClick={() => requestControllerRef.current?.abort()} className="inline-flex items-center gap-2 rounded-[4px] border border-border px-4 py-2 text-[13px] font-semibold hover:bg-secondary">
                  <Square size={12} /> Cancel
                </button>
              ) : (
                <button onClick={event => void sendRequest(event.currentTarget)} disabled={!browserRequest.request} className="gum-button inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold disabled:pointer-events-none disabled:opacity-40">
                  <Play size={14} /> Send
                </button>
              )}
            </ToolBar>
          </ToolCard>

          <ResponseCard header={header} sending={sending} error={clientError} response={clientResponse} view={responseView} onView={setResponseView} />
        </SplitPanes>
        )}
      </PaneTransitions>
    </div>
  );
}

function Converter({ input, onInput, target, onTarget, text, error }: {
  input: string;
  onInput: (value: string) => void;
  target: Target;
  onTarget: (target: Target) => void;
  text: string;
  error: string | null;
}) {
  return (
    <div className="space-y-4">
      <ChoiceGroup aria-label="Conversion target" className="flex flex-wrap gap-1.5">
        {TARGETS.map((item) => <ToolChip key={item.id} active={target === item.id} onClick={() => onTarget(item.id)}>{item.label}</ToolChip>)}
      </ChoiceGroup>
      <SplitPanes className="grid gap-4 md:grid-cols-2">
        <ToolCard minHeight="min-h-80">
          <ToolTextarea
            value={input}
            onChange={onInput}
            placeholder={'curl \'https://api.example.com/users\' \\\n  -H \'Authorization: Bearer TOKEN\' \\\n  -H \'Content-Type: application/json\' \\\n  --data-raw \'{"name":"Ada"}\''}
          />
          <ToolBar>
            <span className="text-xs text-muted-foreground">Paste a cURL command</span>
            {input && <button onClick={() => onInput('')} className="text-xs text-muted-foreground hover:text-foreground">Clear</button>}
          </ToolBar>
        </ToolCard>
        <ToolCard minHeight="min-h-80">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <span className="text-[13px] font-bold">{TARGETS.find((item) => item.id === target)?.label}</span>
            {text && <CopyButton text={text} label="Copy" size={14} className="inline-flex items-center gap-2 rounded-[4px] border border-border px-3 py-2 text-[12px] font-semibold hover:bg-secondary" />}
          </div>
          {error ? (
            <div className="flex-1 p-5 font-mono text-sm text-destructive">{error}</div>
          ) : text ? (
            <CodeHighlight code={text} language={target === 'python' ? 'python' : 'typescript'} className="flex-1 p-5" />
          ) : (
            <EmptyState icon={Terminal} title="Code will land here" description="Paste a cURL command to generate fetch, Axios, Python, and more." />
          )}
        </ToolCard>
      </SplitPanes>
    </div>
  );
}

function RequestSummary({ parsed, omittedHeaders }: { parsed: ParsedCurl; omittedHeaders: string[] }) {
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex min-w-0 items-center gap-2">
        <span className="rounded-[3px] bg-primary px-2 py-1 font-mono font-bold text-primary-foreground">{parsed.method}</span>
        <span className="min-w-0 truncate font-mono text-foreground" title={parsed.url}>{parsed.url}</span>
      </div>
      <p className="text-muted-foreground">{Object.keys(parsed.headers).length} headers · {parsed.body === null ? 'No body' : `${new Blob([parsed.body]).size} B body`}</p>
      {omittedHeaders.length > 0 && <p className="text-amber-700 dark:text-amber-400">Browser omits: {omittedHeaders.join(', ')}</p>}
    </div>
  );
}

function ResponseCard({ header, sending, error, response, view, onView }: {
  header: React.RefObject<HTMLHeadingElement | null>;
  sending: boolean;
  error: string;
  response: ClientResponse | null;
  view: ResponseView;
  onView: (view: ResponseView) => void;
}) {
  const copyText = view === 'body' ? response?.body : response?.headers.map(([key, value]) => `${key}: ${value}`).join('\n');
  return (
    <ToolCard minHeight="min-h-[560px]">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <h3 ref={header} className="text-[15px] font-bold">Response</h3>
          {response && <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{response.status} {response.statusText} · {response.elapsed} ms · {response.size} B</p>}
        </div>
        {response && (
          <div className="flex items-center gap-2">
            <ChoiceGroup aria-label="Response view" className="flex gap-1">
              <ToolChip active={view === 'body'} onClick={() => onView('body')}>Body</ToolChip>
              <ToolChip active={view === 'headers'} onClick={() => onView('headers')}>Headers</ToolChip>
            </ChoiceGroup>
            {copyText && <CopyButton key={view} text={copyText} label="Copy" size={14} className="inline-flex items-center gap-2 rounded-[4px] border border-border px-3 py-2 text-[12px] font-semibold hover:bg-secondary" title={`Copy response ${view}`} />}
          </div>
        )}
      </div>
      {sending ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle size={18} className="animate-spin" /> Sending request…</div>
      ) : error ? (
        <div className="flex-1 p-5 text-sm leading-6 text-destructive">{error}</div>
      ) : response ? (
        view === 'body' ? (
          <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-[13px] leading-6 text-foreground">{response.body || '(empty response)'}</pre>
        ) : (
          <div className="flex-1 overflow-auto p-5">
            {response.headers.map(([name, value]) => (
              <div key={name} className="grid gap-1 border-b border-border/40 py-2 text-[12px] sm:grid-cols-[180px_1fr]">
                <span className="font-mono font-semibold text-foreground">{name}</span>
                <span className="break-all font-mono text-muted-foreground">{value}</span>
              </div>
            ))}
          </div>
        )
      ) : (
        <EmptyState icon={Activity} title="No response yet" description="Send the request to inspect its status, timing, headers, and body." />
      )}
      <ToolBar>
        <span className="text-[11px] text-muted-foreground">Credentials are not sent automatically.</span>
      </ToolBar>
    </ToolCard>
  );
}
