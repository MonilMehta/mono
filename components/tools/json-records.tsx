'use client';

import { useMemo, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { jsonToCsv } from '@/lib/csv-utils';

type Row = Record<string, unknown>;
function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function recordSets(value: unknown): [string, Row[]][] {
  const sets: [string, unknown][] = Array.isArray(value) ? [['$', value]] : isRow(value) ? Object.entries(value) : [];
  return sets.filter((entry): entry is [string, Row[]] => Array.isArray(entry[1]) && entry[1].length > 0 && entry[1].every(isRow));
}

export function JsonRecords({ sets }: { sets: [string, Row[]][] }) {
  const [index, setIndex] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('');
  const rows = (sets[index] ?? sets[0])[1];
  const columns = useMemo(() => [...new Set(rows.flatMap(row => Object.keys(row)))], [rows]);
  const filtered = useMemo(() => filter ? rows.filter(row => JSON.stringify(row).toLowerCase().includes(filter.toLowerCase())) : rows, [rows, filter]);
  const pages = Math.max(1, Math.ceil(filtered.length / 30));
  const current = Math.min(page, pages - 1);
  return <section className="records-panel">
    <div className="records-toolbar">
      <label>Records<select value={index} onChange={event => { setIndex(Number(event.target.value)); setPage(0); setFilter(''); }}>{sets.map(([key], i) => <option value={i} key={key}>{key}</option>)}</select></label>
      <input aria-label="Filter rows" placeholder="Filter rows…" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }} />
      {filtered.length > 0 && columns.length > 0 && <CopyButton text={() => jsonToCsv(filtered, ',', columns)} label="Copy CSV" className="inline-flex items-center gap-2" />}
    </div>
    <div className="records-scroll"><table><thead><tr>{columns.map(col => <th key={col}>{col}</th>)}</tr></thead><tbody>
      {filtered.slice(current * 30, current * 30 + 30).map((row, i) => <tr key={i}>{columns.map(col => <td key={col}>{Object.hasOwn(row, col) ? typeof row[col] === 'string' ? row[col] as string : JSON.stringify(row[col]) : '—'}</td>)}</tr>)}
    </tbody></table></div>
    <div className="records-footer"><span>{filtered.length} rows · {columns.length} columns</span><button disabled={!current} onClick={() => setPage(current - 1)}>Previous</button><span>{current + 1} / {pages}</span><button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button></div>
  </section>;
}
