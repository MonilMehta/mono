'use client';

import { ChoiceGroup } from '@/components/choice-group';
import Link from 'next/link';
import { useFlip } from './motion';
import { useRef, useState } from 'react';
import { ChevronDown, Pin, Search } from 'lucide-react';
import { TOOL_GROUPS, getTool, type ToolId } from '@/lib/tools-registry';
import { DayBand } from './day-band';
import { ToolArt } from './tool-art';
import { PasteIntake } from './paste-intake';
import type { ToolPins } from './use-pinned-tools';
import type { ToolProps } from '@/lib/paste-routing';
import styles from './tools/workbench.module.css';

// Every group's colour, since every tool is here.
const BAND = ['--data', '--design', '--build', '--utilities', '--foreground'];
const featuredIds = ['image', 'checksum', 'clamp'];
const collection = [
  ...featuredIds.map(id => getTool(id)!),
  ...TOOL_GROUPS.flatMap(group => group.tools).filter(tool => !featuredIds.includes(tool.id)),
];
const categories = [{ id: 'all', label: 'All tools' }, ...TOOL_GROUPS];

type Props = ToolPins & Required<Pick<ToolProps, 'openTool'>> & { onSelect: (id: ToolId) => void };

export default function ToolLibrary({ openTool, onSelect, pinned, togglePin }: Props) {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [today] = useState(Date.now);
  const grid = useRef<HTMLDivElement>(null);
  useFlip(grid, category);
  const words = query.trim().toLowerCase().split(/\s+/);
  const results = collection.filter(tool => {
    if (category !== 'all' && tool.category !== category) return false;
    const fields = [tool.label, tool.description, ...(tool.keywords ?? [])].join(' ').toLowerCase();
    return words.every(word => fields.includes(word));
  });

  return (
    <div className={styles.workspace}>
      <DayBand now={today} inks={BAND} sun={false} />
      <PasteIntake openTool={openTool} />
      <div className={styles.catalogControls}>
        <ChoiceGroup className={styles.filters} aria-label="Tool categories">
          {categories.map(item => (
            <button key={item.id} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}{item.id === 'all' && <span className='ml-1.5 opacity-70'>{collection.length}</span>}</button>
          ))}
        </ChoiceGroup>
        <label className={styles.category}>
          <select aria-label="Tool category" value={category} onChange={event => setCategory(event.target.value)}>
            {categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true"/>
        </label>
        <label className={styles.search}>
          <Search size={15} />
          <input aria-label="Filter tools" type="search" placeholder="Filter tools…" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      <div ref={grid} className={styles.catalog}>
        {results.map(({ id, label, description, category: group, icon: Icon }) => {
          const isPinned = pinned.includes(id);
          const action = isPinned ? 'Unpin' : 'Pin';
          return (
            <div key={id} data-flip={id} data-group={group} className={styles.toolItem}>
              <Link href={`/?tool=${id}`} className={styles.toolLink} prefetch={false}
                onNavigate={event => { event.preventDefault(); onSelect(id); }}>
                <ToolArt id={id} />
                <strong><Icon size={17} strokeWidth={1.7} />{label}</strong>
                <span>{description}</span>
              </Link>
              <button className={styles.pin} aria-pressed={isPinned} onClick={() => togglePin(id)}
                aria-label={`${action} ${label}`} title={isPinned ? 'Unpin from sidebar' : 'Pin to sidebar'}>
                <Pin size={15} fill={isPinned ? 'currentColor' : 'none'} />
              </button>
            </div>
          );
        })}
      </div>
      {!results.length && (
        <div role="status" className="py-8 text-center text-sm text-muted-foreground">
          No tools match these filters.
          <button className="ml-2 font-medium text-primary" onClick={() => { setCategory('all'); setQuery(''); }}>Clear filters</button>
        </div>
      )}
    </div>
  );
}
