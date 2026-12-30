'use client';

import { ChoiceGroup } from '@/components/choice-group';
import { play, visible } from '@/components/motion';
import { SplitFlap } from '@/components/split-flap';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Link, LoaderCircle, Send } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { buildMockConfig, isValidMockId, MOCK_METHODS, MOCK_TTL_SECONDS, type MockMethod } from '@/lib/mock-api';

const INITIAL_BODIES: Record<MockMethod, string> = {
  GET: '{\n  "items": []\n}',
  POST: '{\n  "created": true\n}',
  PATCH: '{\n  "updated": true\n}',
};
const STATUS_OPTIONS = [200, 201, 202, 204, 400, 404, 500];
const METHOD_COLORS: Record<MockMethod, string> = { GET: 'text-foreground', POST: 'text-emerald-700 dark:text-emerald-400', PATCH: 'text-orange-600 dark:text-orange-400' };
type TestResult = { status: number; body: string; elapsed: number } | { error: string };

function prettyJson(value: string) { try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; } }

export default function MockApiTool() {
  const [origin, setOrigin] = useState('');
  const [route, setRoute] = useState('todos');
  const [method, setMethod] = useState<MockMethod>('PATCH');
  const [bodies, setBodies] = useState(INITIAL_BODIES);
  const [statuses, setStatuses] = useState<Record<MockMethod, number>>({ GET: 200, POST: 201, PATCH: 200 });
  const [endpoint, setEndpoint] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [sending, setSending] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    setOrigin(window.location.origin);
    return () => activeRequest.current?.abort();
  }, []);

  const codeStart = endpoint.lastIndexOf('=') + 1;
  const displayOrigin = origin || 'https://mono.monilmehta.com';
  const noContent = statuses[method] === 204;
  const result = useMemo(() => {
    try {
      return { ...buildMockConfig(route, statuses, bodies), error: '' };
    } catch (error) {
      return { config: null, error: error instanceof Error ? error.message : 'Invalid response.' };
    }
  }, [bodies, route, statuses]);

  const dot = useRef<HTMLSpanElement>(null);
  const invalid = useRef(false);
  useLayoutEffect(() => {
    const recovered = invalid.current && !result.error;
    invalid.current = false;
    if (!recovered || bodies[method].length > 32000 || !visible(dot.current)) return;
    const ring = play(dot.current, { boxShadow: ['0 0 0 0 currentColor', '0 0 0 7px transparent'] }, { duration: 360 });
    return () => ring?.cancel();
  }, [result, method, bodies]);

  function resetRequest(keepEndpoint = false) {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setCreating(false);
    setSending(false);
    if (!keepEndpoint) setEndpoint('');
    setCreateError('');
    setTestResult(null);
  }

  function chooseMethod(next: MockMethod) {
    if (method === next) return;
    setMethod(next);
    if (sending) resetRequest(true);
    else setTestResult(null);
  }

  async function runRequest(test: boolean) {
    if (!result.config || sending || creating) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    const { signal } = controller;
    setSending(test);
    setCreating(!endpoint);
    setCreateError('');
    setTestResult(null);
    let url = endpoint;
    try {
      if (!url) {
        const response = await fetch('/api/mock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(result.config),
          signal,
        });
        const body = await response.json().catch(() => ({}));
        if (signal.aborted) return;
        if (!response.ok || !isValidMockId(body.id)) throw new Error(body.error || 'Could not create endpoint.');
        url = `${window.location.origin}/mock/${result.path}?id=${body.id}`;
        setEndpoint(url);
      }
      if (test) {
        const startedAt = performance.now();
        const response = await fetch(url, { method, signal });
        const body = prettyJson(await response.text());
        if (!signal.aborted) setTestResult({ status: response.status, body, elapsed: Math.round(performance.now() - startedAt) });
      }
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : 'Request failed.';
      if (url) setTestResult({ error: message });
      else setCreateError(message);
    } finally {
      if (!signal.aborted) {
        activeRequest.current = null;
        setCreating(false);
        setSending(false);
      }
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <header className="workspace-masthead"><div>
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.035em] text-foreground">Mock API</h1>
        <p className="mt-1 text-[16px] text-foreground/78">
          Configure JSON responses for a shareable mock endpoint.
        </p>
      </div></header>

      <section className="surface-panel overflow-hidden rounded-[4px] bg-card">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:p-5">
          <span className="text-[13px] font-semibold text-foreground">Endpoint</span>
          <div className="gum-input flex min-w-0 flex-1 flex-wrap items-center gap-y-1 px-3 py-2.5 font-mono text-[13px]">
            <span className="max-w-full break-all text-muted-foreground">{displayOrigin}/mock/</span>
            <input
              value={route}
              onChange={(event) => {
                setRoute(event.target.value);
                resetRequest();
              }}
              aria-label="Mock API route"
              className="min-w-20 flex-1 basis-20 bg-transparent pl-0.5 text-foreground outline-none"
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {endpoint ? (
              <>
                <CopyButton
                  text={endpoint}
                  label="Copy URL"
                  title="Copy endpoint URL"
                  className="inline-flex items-center gap-2 rounded-[4px] border border-border px-3 py-2 text-[13px] font-medium text-foreground hover:bg-secondary"
                />
                <a
                  href={endpoint}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open endpoint"
                  title="Open endpoint"
                  className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-border text-foreground hover:bg-secondary"
                >
                  <ExternalLink size={16} />
                </a>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void runRequest(false)}
                disabled={!result.config || creating}
                className="inline-flex h-9 items-center gap-2 rounded-[4px] border border-border px-3 text-[13px] font-medium text-foreground hover:bg-secondary disabled:opacity-40"
              >
                {creating ? <LoaderCircle size={14} className="animate-spin" /> : <Link size={14} />}
                {creating ? 'Creating' : 'Create URL'}
              </button>
            )}
          </div>
        </div>
        {(endpoint || createError) && (
          <div className={`break-all border-b border-border px-4 py-2.5 font-mono text-[11px] sm:px-5 ${createError ? 'text-destructive' : 'text-muted-foreground'}`}>
            {createError || <>{endpoint.slice(0, codeStart)}<SplitFlap mode="endpoint" value={endpoint.slice(codeStart)} /> · expires in {MOCK_TTL_SECONDS / 3_600} hours</>}
          </div>
        )}

        <div className="overflow-x-auto border-b border-border px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-5">
          <ChoiceGroup aria-label="HTTP method" className="flex min-w-max gap-8">
            {MOCK_METHODS.map((item) => (
              <button
                key={item} aria-pressed={method === item}
                type="button"
                onClick={() => chooseMethod(item)}
                className={`flex items-center gap-2 border-b-[3px] py-4 text-[13px] font-semibold transition-colors ${
                  method === item
                    ? `border-primary ${METHOD_COLORS[item]}`
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{item}</span>
                <span className="font-mono text-[11px] text-muted-foreground"><SplitFlap mode="status" value={String(statuses[item])} /></span>
              </button>
            ))}
          </ChoiceGroup>
        </div>

        <div className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-bold text-foreground">Response</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{noContent ? '204 sends an empty response. Your JSON draft is preserved.' : `JSON body returned for ${method} requests.`}</p>
            </div>
            <label className="flex items-center gap-2 text-[13px] font-medium text-foreground">
              Status
              <select
                value={statuses[method]}
                onChange={(event) => {
                  setStatuses((current) => ({ ...current, [method]: Number(event.target.value) }));
                  resetRequest();
                }}
                aria-label={`${method} response status`}
                className="h-9 w-[78px] rounded-[4px] border border-border bg-card px-2 text-[13px] outline-none focus:ring-2 focus:ring-primary/40"
              >
                {STATUS_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </div>

          {!noContent && <div className="flex min-h-[410px] overflow-hidden rounded-[4px] border border-border bg-card">
            <div className="hidden w-12 shrink-0 border-r border-border bg-secondary/20 py-4 text-right font-mono text-[12px] leading-7 text-muted-foreground sm:block">
              {bodies[method].split('\n').map((_, index) => <div key={index} className="pr-3">{index + 1}</div>)}
            </div>
            <textarea
              value={bodies[method]}
              onChange={(event) => {
                invalid.current = !!result.error;
                setBodies((current) => ({ ...current, [method]: event.target.value }));
                resetRequest();
              }}
              aria-label={`${method} JSON response`}
              spellCheck={false}
              className="min-h-[410px] w-full resize-y bg-transparent px-4 py-4 font-mono text-[13px] leading-7 text-foreground outline-none"
            />
          </div>}

          <div role="status" className={`flex items-center gap-2 pt-3 text-[12px] font-medium ${result.error ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}>
            <span ref={dot} className={`h-2 w-2 rounded-full ${result.error ? 'bg-destructive' : 'bg-emerald-600'}`} />
            {result.error || (noContent ? 'No content' : 'Valid JSON')}
          </div>
        </div>

        {testResult && (
          <div className="border-t border-border px-4 py-4 sm:px-5">
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="font-bold">Response preview</span>
              {'status' in testResult && (
                <span className="font-mono text-[12px] text-emerald-700 dark:text-emerald-400">
                  {testResult.status} · {testResult.elapsed} ms
                </span>
              )}
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words border border-border bg-secondary/20 p-3 font-mono text-[12px] leading-5">
              {'error' in testResult ? testResult.error : testResult.body || '(empty response)'}
            </pre>
          </div>
        )}

        <div className="flex items-center gap-3 border-t border-border px-4 py-4 sm:px-5">
          <button
            type="button"
            onClick={() => void runRequest(true)}
            disabled={!result.config || sending || creating}
            className="gum-button inline-flex h-10 shrink-0 items-center gap-2 px-4 text-[13px] font-semibold disabled:opacity-40"
          >
            {sending ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
            {sending ? 'Sending' : 'Test endpoint'}
          </button>
          <code className={`hidden min-w-0 flex-1 truncate font-mono text-[11px] ${result.error ? 'text-destructive' : 'text-muted-foreground'} sm:block`}>
            {endpoint ? `curl -X ${method} '${endpoint}'` : result.error || 'Creates a short endpoint automatically'}
          </code>
          {endpoint && <CopyButton text={`curl -X ${method} '${endpoint}'`} size={14} title="Copy cURL command" />}
        </div>
      </section>
    </div>
  );
}
