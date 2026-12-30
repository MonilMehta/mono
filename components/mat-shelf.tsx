'use client';

import { useEffect, useRef, useState } from 'react';
import { ScrapIcon, scrapLine } from './desk-scrap';
import { still } from './motion';
import type { Scrap } from '@/lib/desk';

/** Recent work that sits out of sight below the tasks waits in a strip along the bottom edge. */
export function MatShelf({ items, label, open }: { items: Scrap[]; label: (scrap: Scrap) => string | undefined; open: (scrap: Scrap) => void }) {
  const shelf = useRef<HTMLElement>(null);
  const [below, setBelow] = useState<string[]>([]);
  const [room, setRoom] = useState(1);
  const ids = items.map(item => item.id).join(',');
  const scroller = () => shelf.current?.parentElement?.querySelector('.task-board-scroll, .task-list');
  const card = (id: string) => scroller()?.querySelector(`[data-work="${id}"]`);

  useEffect(() => {
    const frame = shelf.current?.parentElement;
    if (!frame) return;
    const observer = new ResizeObserver(() => setRoom(Math.max(1, Math.floor((frame.clientWidth - 56) / 164))));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = scroller();
    if (!root) return;
    const hidden = new Set<string>();
    const observer = new IntersectionObserver(entries => {
      for (const { target, intersectionRatio, boundingClientRect, rootBounds } of entries) {
        const id = (target as HTMLElement).dataset.work!;
        if (rootBounds && intersectionRatio < .4 && boundingClientRect.top > rootBounds.top + rootBounds.height / 2) hidden.add(id);
        else hidden.delete(id);
      }
      setBelow([...hidden]);
    }, { root, threshold: [0, .4] });
    ids.split(',').forEach(id => { const node = id && card(id); if (node) observer.observe(node); });
    return () => observer.disconnect();
  }, [ids]);

  const waiting = items.filter(item => below.includes(item.id));
  const shown = waiting.length > room ? waiting.slice(0, Math.max(1, room - 1)) : waiting;
  return <nav ref={shelf} className="mat-shelf" aria-label="Recent work further down" hidden={!waiting.length}>
    {shown.map(scrap => <button key={scrap.id} onClick={() => open(scrap)} title={label(scrap) ?? scrapLine(scrap)}>
      <ScrapIcon scrap={scrap} size={14} /><span>{label(scrap) ?? scrapLine(scrap)}</span>
    </button>)}
    {waiting.length > shown.length && <button className="mat-shelf-more" aria-label={`Show ${waiting.length - shown.length} more further down`}
      onClick={() => {
        const next = card(waiting[shown.length].id);
        next?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
        // This button goes away once the cards are in view, so the keyboard moves on to them.
        next?.querySelector<HTMLElement>('.board-task-drag, .task-list-title')?.focus({ preventScroll: true });
      }}>+{waiting.length - shown.length}</button>}
  </nav>;
}
