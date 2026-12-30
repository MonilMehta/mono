'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { GitCompare, GitPullRequest } from 'lucide-react';
import { ago, CLOCK_ID, scrapHeight, type Scrap } from '@/lib/desk';
import { compareJson } from '@/lib/json-compare';
import { getTool } from '@/lib/tools-registry';
import { still } from './motion';

const WORDS: Partial<Record<Scrap['tool'], string>> = { curl: 'CURL', base64: 'TOKEN', timestamp: 'TIME', markdown: 'TEXT', image: 'IMAGE' };
/** What the squares spell when this lands on the mat. */
export const scrapWord = ({ tool, compare }: Pick<Scrap, 'tool' | 'compare'>) => compare !== undefined ? 'DIFF' : WORDS[tool] ?? tool.slice(0, 5).toUpperCase();

export function scrapTitle(scrap: Scrap) {
  if (scrap.id === CLOCK_ID) return 'Unix time';
  if (scrap.tool === 'github') return 'Pull requests';
  if (scrap.compare !== undefined) return 'Diff';
  return scrap.name && !/^(untitled|pasted\.md$)/.test(scrap.name) ? scrap.name : getTool(scrap.tool)?.label ?? 'Text';
}

/** Enough of the work to tell two cards of one kind apart, in a single line. */
export function scrapLine(scrap: Scrap) {
  const title = scrapTitle(scrap);
  if (scrap.compare !== undefined || scrap.unsaved || scrap.tool === 'svg' || title === scrap.name) return title;
  const sample = scrap.text.slice(0, 400);
  // Minified and formatted JSON read the same here.
  return (scrap.tool === 'json' ? sample.replace(/"\s*:\s*/g, '": ').replace(/,\s*(?=["{[])/g, ', ') : sample).trim().replace(/^https?:\/\//, '').replace(/["{}[\]#*`]+/g, ' ').replace(/\s+/g, ' ').replace(/ (?=[:,])/g, '').trim().slice(0, 80) || title;
}

function colored(json: string) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of json.matchAll(/("(?:\\.|[^"\\])*")(\s*:)?|-?\b\d+(?:\.\d+)?(?:[eE][-+]?\d+)?\b|\b(?:true|false|null)\b/g)) {
    parts.push(json.slice(at, match.index));
    const [whole, string, colon] = match;
    parts.push(<span key={match.index} className={string ? colon ? 'scrap-key' : 'scrap-string' : 'scrap-number'}>{string ?? whole}</span>, colon ?? '');
    at = match.index + whole.length;
  }
  parts.push(json.slice(at));
  return parts;
}

function pretty(text: string) {
  // Never reformat through JavaScript numbers when that could change a long ID.
  if (text.includes('\n') || text.length > 20_000 || /\d{16}/.test(text)) return text;
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}

function when(text: string) {
  const value = text.trim(), number = /^-?\d+(\.\d+)?$/.test(value);
  const date = new Date(number ? Number(value) * (Math.abs(Number(value)) < 1e11 ? 1000 : 1) : value);
  if (Number.isNaN(date.getTime())) return { big: value, small: '' };
  return number ? { big: date.toISOString().slice(11, 19), small: date.toISOString() } : { big: String(Math.floor(date.getTime() / 1000)), small: value };
}

function Clock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    return () => clearInterval(timer);
  }, []);
  return <><div className="scrap-big">{Math.floor(now / 1000)}</div><p className="scrap-small">{new Date(now).toISOString().slice(0, 19)}Z</p></>;
}

function Changes({ before, after }: { before: string; after: string }) {
  const changes = useMemo(() => { try { return compareJson(before, after).changes; } catch { return null; } }, [before, after]);
  if (!changes) return <div className="scrap-text">Two versions to compare</div>;
  if (!changes.length) return <div className="scrap-text">No differences</div>;
  const shown = changes.length > 4 ? changes.slice(0, 3) : changes;
  return <div className="scrap-changes">
    {shown.map((change, i) => <div key={i}>{change.path}: {change.kind === 'reordered' ? 'new order' : <>
      {change.before && <del>{change.before.text}</del>}{change.before && change.after && ' → '}{change.after && <ins>{change.after.text}</ins>}
    </>}</div>)}
    {changes.length > shown.length && <div>{changes.length - shown.length} more</div>}
  </div>;
}

function Content({ scrap: { id, tool, text, compare } }: { scrap: Scrap }) {
  const sample = text.slice(0, 1500);
  if (id === CLOCK_ID) return <Clock />;
  if (compare !== undefined) return <Changes before={text} after={compare} />;
  if (tool === 'json') return <pre className="scrap-code">{colored(pretty(text).slice(0, 700))}</pre>;
  if (tool === 'color') return <div className="scrap-swatch" style={{ background: text.trim() }} />;
  if (tool === 'svg' && text.length < 200_000) return <img className="scrap-image" draggable={false} alt="" src={`data:image/svg+xml,${encodeURIComponent(text)}`} />;
  if (tool === 'timestamp') { const { big, small } = when(text); return <><div className="scrap-big">{big}</div><p className="scrap-small">{small}</p></>; }
  if (tool === 'markdown' || tool === 'text') return <div className="scrap-text">{sample}</div>;
  return <pre className="scrap-code is-wrapped">{sample}</pre>;
}

export function ScrapIcon({ scrap, size }: { scrap: Scrap; size: number }) {
  const Icon = scrap.compare !== undefined ? GitCompare : scrap.tool === 'github' ? GitPullRequest : getTool(scrap.tool)?.icon;
  return Icon && <Icon size={size} />;
}

export function ScrapPaper({ scrap, now, note, children }: { scrap: Scrap; now: number; note?: string; children?: ReactNode }) {
  return <article className="task-paper scrap-paper" style={{ height: scrapHeight(scrap) }}>
    <div className="scrap-heading">
      <ScrapIcon scrap={scrap} size={14} /><span>{scrapTitle(scrap)}</span>
      {scrap.id !== CLOCK_ID && <small title={scrap.unsaved === 'secret' ? 'This looks like it holds a password or token, so Mono forgets it when you reload.' : scrap.unsaved ? 'This browser’s storage is full or switched off, so this is gone when you reload.' : undefined}>{note ?? (scrap.unsaved ? 'Not saved' : ago(scrap.usedAt, now))}</small>}
    </div>
    {children ?? <Content scrap={scrap} />}
  </article>;
}

/** The scrap grows to fill the page, then the tool takes its place. */
export function growInto(card: Element | null | undefined, open: () => void) {
  const page = card?.closest('main');
  // The second click of a double-click has nothing left to open.
  if (document.querySelector('.scrap-growing')) return;
  if (!card || !page || still()) return open();
  const from = card.getBoundingClientRect(), to = page.getBoundingClientRect(), sheet = document.createElement('div');
  sheet.className = 'scrap-growing';
  document.body.append(sheet);
  const box = (rect: DOMRect) => ({ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  Object.assign(sheet.style, box(to));
  sheet.animate([{ ...box(from), background: '#fdfcf6', borderRadius: '3px' }, { ...box(to) }], { duration: 230, easing: 'cubic-bezier(.3,0,.1,1)' });
  // Timers, not animation events: a slow or hidden page must still open the tool.
  setTimeout(() => {
    open();
    sheet.animate({ opacity: [1, 1, 0] }, { duration: 260, easing: 'ease-out', fill: 'forwards' });
    setTimeout(() => sheet.remove(), 280);
  }, 230);
}
