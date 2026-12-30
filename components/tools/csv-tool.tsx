'use client';
import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';
import { useOutputAction } from './scramble';

import { ChoiceGroup } from '@/components/choice-group';
import { SplitPanes } from '@/components/bubble';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { useMemo, useState } from 'react';
import { Table2 } from 'lucide-react';
import { ToolCard, ToolTextarea, ToolBar, EmptyState, ToolChip } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import { CodeHighlight } from '@/components/code-highlight';
import { formatJsonSource } from '@/lib/json-utils';
import {
  csvToJson,
  jsonToCsv,
  jsonToMarkdownTable,
  type Delimiter,
} from '@/lib/csv-utils';

type Mode = 'csv-to-json' | 'json-to-csv' | 'json-to-md';

export default function CsvTool({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'csv', input);
  const [mode, setMode] = useState<Mode>(() => /^\s*[\[{]/.test(input) ? 'json-to-csv' : 'csv-to-json');
  const [delimiter, setDelimiter] = useState<Delimiter | 'auto'>('auto');

  const result = useMemo(() => {
    if (!input.trim()) return { ok: true as const, text: '', error: null as string | null };
    try {
      if (mode === 'csv-to-json') {
        const data = csvToJson(input, delimiter === 'auto' ? undefined : delimiter);
        return { ok: true as const, text: JSON.stringify(data, null, 2), error: null };
      }
      const source = formatJsonSource(input, 0);
      if (!source.ok) throw new Error(source.error.message);
      if (source.warning) throw new Error('Use unique keys and quote high-precision numbers to export without losing values.');
      const parsed = source.data;
      if (mode === 'json-to-csv') {
        const delim = delimiter === 'auto' ? ',' : delimiter;
        return { ok: true as const, text: jsonToCsv(parsed, delim), error: null };
      }
      return { ok: true as const, text: jsonToMarkdownTable(parsed), error: null };
    } catch (e) {
      return { ok: false as const, text: '', error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, mode, delimiter]);

  const { trigger, capture, action, consume } = useOutputAction();
  const pane = useRef<HTMLPreElement>(null);
  useLayoutEffect(() => {
    const box = pane.current;
    if (!consume() || !box || result.text.length > 32000 || still() || !visible(box)) return;
    const animations: (Animation | undefined)[] = [];
    let record = 0;
    for (const line of box.children) {
      if (line.getBoundingClientRect().top >= Math.min(innerHeight, box.getBoundingClientRect().bottom)) break;
      if (!visible(line, box)) continue;
      if (mode !== 'csv-to-json' || line.lastElementChild?.textContent === '  {') record++;
      animations.push(play(line, { opacity: [0, 1], transform: ['translateX(-18px)', 'none'] },
        { duration: 215, delay: Math.min(record, 8) * 19 }));
    }
    return () => animations.forEach(a => a?.cancel());
  }, [action, result]);

  return (
    <div onInputCapture={capture} className="w-full space-y-4">
      <ChoiceGroup aria-label="CSV conversion" className="flex flex-wrap items-center gap-2">
        {(
          [
            ['csv-to-json', 'CSV → JSON'],
            ['json-to-csv', 'JSON → CSV'],
            ['json-to-md', 'JSON → Markdown'],
          ] as const
        ).map(([id, label]) => (
          <ToolChip key={id} active={mode === id} onClick={() => { trigger(); setMode(id); }}>
            {label}
          </ToolChip>
        ))}
        {mode !== 'json-to-md' && (
          <select
            aria-label="Delimiter"
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value as Delimiter | 'auto')}
            className="ml-auto px-3 h-8 rounded-lg bg-secondary/60 text-xs border border-border/40 focus:outline-none"
          >
            <option value="auto">{mode === 'csv-to-json' ? 'Delimiter: auto' : 'Default (comma)'}</option>
            <option value=",">Comma (,)</option>
            <option value={"\t"}>Tab (TSV)</option>
            <option value=";">Semicolon (;)</option>
          </select>
        )}
      </ChoiceGroup>

      <SplitPanes className="grid md:grid-cols-2 gap-4">
        <ToolCard minHeight="min-h-80">
          <ToolTextarea
            value={input}
            onChange={setInput}
            placeholder={
              mode === 'csv-to-json'
                ? 'name,age,city\nAda,36,London\nGrace,41,NYC'
                : '[{"name":"Ada","age":36},{"name":"Grace","age":41}]'
            }
          />
          <ToolBar>
            <span className="text-xs text-muted-foreground">
              {mode === 'csv-to-json' ? 'Paste CSV or TSV' : 'Paste JSON array of objects'}
            </span>
            {input && (
              <button
                onClick={() => setInput('')}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            )}
          </ToolBar>
        </ToolCard>

        <ToolCard minHeight="min-h-80">
          {result.error ? (
            <div role="alert" className="flex-1 p-5 text-sm text-destructive font-mono">{result.error}</div>
          ) : result.text ? (
            <CodeHighlight
              paneRef={pane}
              code={result.text}
              language={mode === 'csv-to-json' ? 'json' : mode === 'json-to-md' ? 'markdown' : 'plain'}
              className="flex-1 p-5"
            />
          ) : (
            <EmptyState
              icon={Table2}
              title={input.trim() ? 'No columns to export' : 'Output ready when you are'}
              description={input.trim() ? 'Add a record with at least one field.' : 'Paste data on the left to convert between CSV, JSON, and Markdown.'}
            />
          )}
          <ToolBar>
            <span className="text-xs text-muted-foreground">
              {result.ok && result.text
                ? `${result.text.split('\n').length} lines`
                : result.error ? 'Check the input' : input.trim() ? 'No output' : 'Waiting for input'}
            </span>
            {result.ok && result.text && <CopyButton text={result.text} size={14} />}
          </ToolBar>
        </ToolCard>
      </SplitPanes>
    </div>
  );
}
