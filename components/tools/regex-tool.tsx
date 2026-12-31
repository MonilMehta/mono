'use client';
import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';

import { SplitPanes } from '@/components/bubble';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { ToolCard, ToolTextarea, ToolBar } from '@/components/tool-card';
import { HighlightedText } from '@/components/highlighted-text';
import type { RegexResult } from '@/lib/regex-matches';

export default function RegexTool() {
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState('g');
  const [testStr, setTestStr] = useState('');
  const [result, setResult] = useState<RegexResult>();
  const { matches, error, truncated } = result ?? { matches: [] };

  useEffect(() => {
    setResult(undefined);
    if (!pattern) return;
    // A slow pattern must not block typing or navigation.
    let worker: Worker | undefined;
    let timeout: number;
    function stop() {
      worker?.terminate();
      window.clearTimeout(timeout);
    }
    function finish(next: RegexResult) {
      stop();
      setResult(next);
    }
    const start = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('../../lib/regex.worker.ts', import.meta.url));
        worker.onmessage = event => finish(event.data);
        worker.onerror = () => finish({ matches: [], error: 'Could not run this pattern.' });
        timeout = window.setTimeout(() => finish({ matches: [], error: 'Matching took too long. Simplify the pattern or shorten the text.' }), 2000);
        worker.postMessage({ pattern, flags, text: testStr });
      } catch {
        finish({ matches: [], error: 'Could not start the regex worker.' });
      }
    }, 120);
    return () => { window.clearTimeout(start); stop(); };
  }, [pattern, flags, testStr]);

  const pane = useRef<HTMLDivElement>(null);
  const previous = useRef(new Set<string>());
  useLayoutEffect(() => {
    if (!pattern) previous.current.clear();
    if (!result || !pane.current) return;
    const old = previous.current;
    const ids = result.matches.slice(0, 30).map(m => m.index + ':' + m.match);
    previous.current = new Set(ids);
    if (still() || testStr.length > 32000) return;
    let order = 0;
    const marks = pane.current.getElementsByTagName('mark');
    const animations = ids.map((id, i) => {
      const mark = marks[i];
      if (old.has(id) || !mark || !visible(mark, pane.current!)) return;
      const color = getComputedStyle(mark).backgroundColor;
      return play(mark, { backgroundColor: ['transparent', 'transparent'],
        boxShadow: [`inset 0 0 ${color}`, `inset ${mark.offsetWidth}px 0 ${color}`] },
        { duration: 260, delay: Math.min(order++ * 25, 190) });
    });
    return () => animations.forEach(a => a?.cancel());
  }, [result, pattern, testStr]);

  const highlighted = useMemo(() => {
    if (!testStr || !matches.length) return testStr;
    const parts: ReactNode[] = [];
    let last = 0;
    matches.forEach((m, i) => {
      if (m.index > last) parts.push(<span key={`t${i}`}>{testStr.slice(last, m.index)}</span>);
      parts.push(
        <mark key={`m${i}`} className="bg-accent/30 rounded px-0.5">{m.match}</mark>
      );
      last = m.index + m.match.length;
    });
    if (last < testStr.length) parts.push(<span key="end">{testStr.slice(last)}</span>);
    return parts;
  }, [testStr, matches]);

  const FLAG_OPTIONS = ['g', 'i', 'm', 's', 'u'];

  return (
    <div className="space-y-4">
      <ToolCard className="p-6" minHeight="min-h-0">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor="regex-pattern" className="text-xs text-muted-foreground">Pattern</label>
            <div className="flex items-center gap-1 mt-1">
              <span className="text-muted-foreground font-mono">/</span>
              <input
                id="regex-pattern"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="[a-z]+@\w+\.\w+"
                className="min-w-0 flex-1 px-3 py-2 rounded-lg bg-secondary font-mono text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="text-muted-foreground font-mono">/{flags}</span>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Flags</label>
            <div className="flex gap-1 mt-1">
              {FLAG_OPTIONS.map((f) => (
                <button
                  key={f}
                  aria-pressed={flags.includes(f)}
                  onClick={() => setFlags((prev) => prev.includes(f) ? prev.replace(f, '') : prev + f)}
                  className={`w-8 h-8 rounded-lg text-xs font-mono font-medium ${
                    flags.includes(f) ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-xs text-destructive mt-2 flex items-center gap-1 break-all">
            <AlertCircle size={12} /> {error}
          </p>
        )}
      </ToolCard>

      <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ToolCard minHeight="min-h-[300px]">
          <div className="px-4 pt-4 text-xs font-medium text-muted-foreground">Test string</div>
          <ToolTextarea label="Test string"
            value={testStr}
            onChange={setTestStr}
            placeholder="String to test against..."
            mono={false}
          />
        </ToolCard>

        <ToolCard minHeight="min-h-[300px]">
          <ToolBar>
            <span className="text-xs text-muted-foreground">
              {pattern && !result ? 'Matching…' : truncated ? 'Showing the first 1,000 matches' : `${matches.length} match${matches.length !== 1 ? 'es' : ''}`}
            </span>
          </ToolBar>
          <div ref={pane} className="p-6 text-sm font-mono whitespace-pre-wrap break-words overflow-auto flex-1">
            {testStr ? (
              matches.length > 0 ? highlighted : <HighlightedText text={testStr} query="" />
            ) : (
              <span className="text-muted-foreground">Matches highlighted here</span>
            )}
          </div>
          {matches.length > 0 && (
            <div className="border-t border-border/20 p-4 space-y-1 max-h-32 overflow-auto">
              {matches.map((m, i) => (
                <div key={i} className="text-xs font-mono flex gap-3">
                  <span className="text-muted-foreground w-6">#{i + 1}</span>
                  <span className="text-accent">{JSON.stringify(m.match)}</span>
                  <span className="text-muted-foreground">@ {m.index}</span>
                </div>
              ))}
            </div>
          )}
        </ToolCard>
      </SplitPanes>
    </div>
  );
}
