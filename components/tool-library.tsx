'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { TOOLS, TOOL_CATEGORIES } from '@/lib/tools-registry';
import { PasteIntake } from './paste-intake';
import type { ToolProps } from '@/lib/paste-routing';
import styles from './tools/workbench.module.css';

const featuredIds = ['image', 'checksum', 'clamp'];
const collection = [
  ...featuredIds.map(id => TOOLS.find(tool => tool.id === id)!),
  ...TOOLS.filter(tool => tool.id !== 'library' && !featuredIds.includes(tool.id)),
];
const categories = TOOL_CATEGORIES.filter(category => collection.some(tool => tool.category === category.id));

export default function ToolLibrary({ openTool }: Required<Pick<ToolProps, 'openTool'>>) {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const results = collection.filter(tool => (category === 'all' || tool.category === category) &&
    [tool.label, tool.description, ...tool.keywords ?? []].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return <div className={styles.workspace}>
    <header className={styles.heading}><strong className="text-2xl font-medium tracking-tight">Pasteboard</strong><span>{collection.length} tools</span></header>
    <PasteIntake openTool={openTool} />
    <div className={styles.catalogControls}>
      <div className={styles.filters} aria-label="Tool categories">
        {[{ id: 'all', label: 'All' }, ...categories].map(item => <button key={item.id} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}
      </div>
      <label className={styles.search}><Search size={15} /><input aria-label="Filter tools" placeholder="Filter tools…" value={query} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    <div className={styles.catalog}>
      {results.map(({ id, label, description, icon: Icon }) => <Link href={`/?tool=${id}`} key={id} className={styles.toolLink}>
        {featuredIds.includes(id) && <div aria-hidden="true" className={styles.toolArt} data-tool={id}>
          {id === 'image' && <><span>JPG</span><b>→</b><span>WebP</span></>}
          {id === 'checksum' && <><code>SHA-256</code><div className={styles.digest}>e3b0 c442<br />98fc 1c14</div></>}
          {id === 'clamp' && <><i>Aa</i><i>Aa</i><i>Aa</i></>}
        </div>}
        <Icon size={22} strokeWidth={1.5} /><ArrowUpRight size={15} className={styles.arrow} />
        <strong>{label}</strong><span>{description}</span>
      </Link>)}
    </div>
    {!results.length && <p role="status">No tools match this filter.</p>}
  </div>;
}
