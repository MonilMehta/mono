'use client';
import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';
import { cover } from './scramble';
import { matchLines } from '@/lib/text-moves';

import { SplitPanes } from '@/components/bubble';
import { useDeferredValue, useMemo, useState } from 'react';
import { CaseSensitive } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { EmptyState, ToolBar, ToolCard } from '@/components/tool-card';
import { CASES, transformText, type TextOptions } from '@/lib/text-tools';
import { useKeepEdits } from '@/lib/desk-store';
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
  useKeepEdits(initial, 'text', input);
  const [options, setOptions] = useState(defaults);
  const text = useDeferredValue(input);
  const output = useMemo(() => transformText(text, options), [text, options]);
  const area = useRef<HTMLTextAreaElement>(null);
  const previous = useRef({ options, output, text });
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { options, output, text };
    const node = area.current;
    if (!node || !old.output || old.output === output || old.text !== text || old.options.casing !== options.casing ||
        Math.max(old.output.length, output.length) > 12000 || still() || !visible(node)) return;
    const before = old.output.split(/\r\n?|\n/);
    const after = output.split(/\r\n?|\n/);
    if (Math.max(before.length, after.length) > 60) return;
    const { layer, clear } = cover(node, 360);
    layer.style.whiteSpace = 'pre';
    const measure = document.createElement('div');
    measure.textContent = old.output + '\n' + output;
    layer.append(measure);
    if (measure.scrollWidth > measure.clientWidth) return clear();
    measure.remove();
    const css = getComputedStyle(node);
    const height = parseFloat(css.lineHeight);
    const top = parseFloat(css.paddingTop) - node.scrollTop;
    const { from, removed } = matchLines(before, after, options.trim !== old.options.trim);
    function row(line: string, index: number) {
      const item = document.createElement('div');
      item.style.position = 'absolute';
      item.style.top = top + index * height + 'px';
      item.textContent = line;
      layer.append(item);
      return item;
    }
    after.forEach((line, i) => {
      const item = row(line, i);
      if (!visible(item, layer)) return;
      const j = from[i];
      if (j === undefined) play(item, { opacity: [0, 1] });
      else {
        const spaces = (s: string) => s.length - s.trimStart().length;
        const x = spaces(before[j]) - spaces(line);
        play(item, { transform: [`translate(${x}ch,${(j - i) * height}px)`, 'none'] }, { delay: removed.length ? 90 : 0, duration: 270 });
      }
    });
    removed.forEach(i => {
      const item = row(before[i] || ' ', i);
      if (!visible(item, layer)) return;
      item.style.textDecoration = 'line-through';
      play(item, { opacity: [1, 1, 0], transform: ['none', 'none', 'scaleY(0)'] }, { duration: 230, fill: 'forwards' });
    });
    return clear;
  }, [options, output, text]);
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
        <ToolCard className="relative" minHeight="min-h-[min(48dvh,480px)]">
          <div className="flex min-h-14 items-center justify-between border-b px-5 text-sm font-medium">
            <span>Result</span>
            {output && input === text && <CopyButton text={output} label="Copy" className="flex items-center gap-1.5" />}
          </div>
          {output ? <textarea ref={area} aria-label="Result" readOnly value={output} className="min-h-48 flex-1 resize-y p-5 font-mono text-sm leading-6" /> :
            <EmptyState icon={CaseSensitive} title={text ? 'No lines left' : 'Your result will appear here'} description={text ? 'Reset the options to see the original text.' : 'Change case or clean up each line as you type.'} />}
          <ToolBar><span className="text-xs text-muted-foreground">{stats(output)}</span></ToolBar>
        </ToolCard>
      </SplitPanes>
    </div>
  );
}
