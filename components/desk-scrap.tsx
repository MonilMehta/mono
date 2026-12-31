'use client';

import { useMemo, type ReactNode } from 'react';
import type { Scrap } from '@/lib/desk';
import { compareJson } from '@/lib/json-compare';
import { getTool } from '@/lib/tools-registry';
import { still } from './motion';

export function scrapTitle(scrap: Scrap) {
  if (scrap.tool === 'github') return 'Pull requests';
  if (scrap.compare !== undefined) return 'Diff';
  return scrap.name && !/^(untitled|pasted\.md$)/.test(scrap.name) ? scrap.name : getTool(scrap.tool)?.label ?? 'Text';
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

export function ScrapContent({ scrap: { tool, text, compare } }: { scrap: Scrap }) {
  const sample = text.slice(0, 1500);
  if (compare !== undefined) return <Changes before={text} after={compare} />;
  if (tool === 'json') return <pre className="scrap-code">{colored(pretty(text).slice(0, 700))}</pre>;
  if (tool === 'color') return <div className="scrap-swatch" style={{ background: text.trim() }} />;
  if (tool === 'svg' && text.length < 200_000) return <img className="scrap-image" draggable={false} alt="" src={`data:image/svg+xml,${encodeURIComponent(text)}`} />;
  if (tool === 'timestamp') { const { big, small } = when(text); return <><div className="scrap-big">{big}</div><p className="scrap-small">{small}</p></>; }
  if (tool === 'markdown' || tool === 'text') return <div className="scrap-text">{sample}</div>;
  return <pre className="scrap-code is-wrapped">{sample}</pre>;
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
  sheet.animate([{ ...box(from), background: getComputedStyle(card).backgroundColor }, { ...box(to) }], { duration: 230, easing: 'cubic-bezier(.3,0,.1,1)' });
  // Timers, not animation events: a slow or hidden page must still open the tool.
  setTimeout(() => {
    open();
    sheet.animate({ opacity: [1, 1, 0] }, { duration: 260, easing: 'ease-out', fill: 'forwards' });
    setTimeout(() => sheet.remove(), 280);
  }, 230);
}
