'use client';

import { SplitPanes } from '@/components/bubble';
import { useDeferredValue, useMemo, useState } from 'react';
import { CaseSensitive } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { EmptyState, ToolBar, ToolCard } from '@/components/tool-card';
import { CASES, transformText, type TextOptions } from '@/lib/text-tools';
import type { ToolProps } from '@/lib/paste-routing';

const defaults: TextOptions = { casing: 'Original', trim: false, unique: false, removeBlank: false, sort: 'original' };
const filters = [['trim', 'Trim lines'], ['removeBlank', 'Remove empty lines'], ['unique', 'Remove duplicates']] as const;

function stats(value: string) {
  const lines = value ? value.split(/\r\n?|\n/).length - Number(/[\r\n]$/.test(value)) : 0;
  const words = value.match(/\S+/g)?.length ?? 0;
  const bytes = new TextEncoder().encode(value).length;
  return [`${lines} line${lines === 1 ? '' : 's'}`, `${words} word${words === 1 ? '' : 's'}`, `${bytes.toLocaleString()} B`].join(' · ');
}

export default function TextTool({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  const [options, setOptions] = useState(defaults);
  const text = useDeferredValue(input);
  const output = useMemo(() => transformText(text, options), [text, options]);
  return (
    <div className="space-y-5">
      <div className="surface-panel flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl p-4 text-sm">
        <label>Case <select className="json-select ml-1" value={options.casing} onChange={event => setOptions({ ...options, casing: event.target.value as TextOptions['casing'] })}>
          {CASES.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <label>Sort <select className="json-select ml-1" value={options.sort} onChange={event => setOptions({ ...options, sort: event.target.value as TextOptions['sort'] })}>
          <option value="original">Original order</option><option value="asc">A to Z</option><option value="desc">Z to A</option>
        </select></label>
        {filters.map(([key, label]) => <label key={key} className="flex items-center gap-2">
          <input type="checkbox" checked={options[key]} onChange={event => setOptions({ ...options, [key]: event.target.checked })} />{label}
        </label>)}
        <button className="ml-auto text-primary" onClick={() => setOptions(defaults)}>Reset options</button>
      </div>
      <SplitPanes className="grid gap-5 md:grid-cols-2">
        <ToolCard minHeight="min-h-[min(48dvh,480px)]">
          <div className="flex min-h-14 items-center justify-between border-b px-5 text-sm font-medium">
            <label htmlFor="source-text">Source</label>
            {input ? <button className="text-muted-foreground" onClick={() => setInput('')}>Clear</button> :
              <button className="text-primary" onClick={() => setInput('API response time\n  userId  \n\nAPI response time\nitem 10\nitem 2')}>Try a sample</button>}
          </div>
          <textarea id="source-text" spellCheck={false} value={input} onChange={event => setInput(event.target.value)}
            className="min-h-48 flex-1 resize-y p-5 font-mono text-sm leading-6" placeholder="Paste text or a list of names…" />
          <ToolBar><span className="text-xs text-muted-foreground">{stats(text)}</span></ToolBar>
        </ToolCard>
        <ToolCard minHeight="min-h-[min(48dvh,480px)]">
          <div className="flex min-h-14 items-center justify-between border-b px-5 text-sm font-medium">
            <span>Result</span>
            {output && input === text && <CopyButton text={output} label="Copy" className="flex items-center gap-1.5" />}
          </div>
          {output ? <textarea aria-label="Result" readOnly value={output} className="min-h-48 flex-1 resize-y p-5 font-mono text-sm leading-6" /> :
            <EmptyState icon={CaseSensitive} title={text ? 'No lines left' : 'Your result will appear here'} description={text ? 'Reset the options to see the original text.' : 'Change case or clean up each line as you type.'} />}
          <ToolBar><span className="text-xs text-muted-foreground">{stats(output)}</span></ToolBar>
        </ToolCard>
      </SplitPanes>
    </div>
  );
}
