'use client';
import { RollingDigits } from './rolling-digits';

import { SplitPanes } from '@/components/bubble';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { useEffect, useState } from 'react';
import { ToolCard, ToolBar } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import { parseIso, parseUnix, type UnixUnit } from '@/lib/timestamps';

function formatRelative(date: Date): string {
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: [number, string][] = [
    [86400000, 'day'],
    [3600000, 'hour'],
    [60000, 'minute'],
    [1000, 'second'],
  ];
  for (const [ms, unit] of units) {
    const n = Math.floor(abs / ms);
    if (n >= 1) return diff < 0 ? `${n} ${unit}${n > 1 ? 's' : ''} ago` : `in ${n} ${unit}${n > 1 ? 's' : ''}`;
  }
  return 'now';
}

export default function TimestampTool({ initial }: ToolProps) {
  const seed = initial?.text?.trim() ?? '';
  const numeric = /^-?\d+(?:\.\d+)?$/.test(seed);
  const [unixInput, setUnixInput] = useState(numeric ? seed : '');
  const [isoInput, setIsoInput] = useState(numeric ? '' : seed);
  const [edited, setEdited] = useState(seed);
  useKeepEdits(initial, 'timestamp', edited);
  const [unit, setUnit] = useState<UnixUnit>('auto');
  const [now, setNow] = useState<Date>();

  useEffect(() => {
    let id: number;
    function sync() {
      window.clearInterval(id);
      if (document.hidden) return;
      setNow(new Date());
      id = window.setInterval(() => setNow(new Date()), 1000);
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', sync); };
  }, []);

  const unix = parseUnix(unixInput, unit);
  const isoDate = parseIso(isoInput);

  return (
    <div className="space-y-6">
      <ToolCard className="p-4 sm:p-6" minHeight="min-h-0">
        {now ? <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Current time</p>
            <p className="text-2xl font-semibold font-mono"><RollingDigits value={now.toLocaleTimeString()} /></p>
            <p className="text-xs text-muted-foreground mt-2">{now.toLocaleDateString()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          </div>
          <div className="space-y-1">
            <CopyRow label="Unix (s)" value={Math.floor(now.getTime() / 1000).toString()} />
            <CopyRow label="Unix (ms)" value={now.getTime().toString()} />
            <CopyRow label="ISO" value={now.toISOString()} />
          </div>
        </div> : <div className="min-h-28 text-sm text-muted-foreground">Reading local time…</div>}
      </ToolCard>

      <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ToolCard minHeight="min-h-0">
          <div className="p-4 border-b border-border/20 flex flex-wrap gap-2 items-center justify-between">
            <p className="text-sm font-medium">Unix → Human</p>
            <select aria-label="Unix unit" className="text-xs bg-secondary rounded-lg p-2" value={unit}
              onChange={event => setUnit(event.target.value as UnixUnit)}>
              <option value="auto">Auto{unix ? ' (' + unix.unit + ')' : ''}</option>
              <option value="s">Seconds</option>
              <option value="ms">Milliseconds</option>
            </select>
          </div>
          <input
            aria-label="Unix timestamp"
            value={unixInput}
            onChange={(e) => { setUnixInput(e.target.value); setEdited(e.target.value); }}
            placeholder="1704067200 or 1704067200000"
            className="w-full px-6 py-4 bg-transparent font-mono text-sm focus:outline-none"
          />
          <ToolBar>
            {unix ? (
              <div className="min-w-0 w-full break-words text-xs space-y-1">
                <p>{unix.date.toLocaleString()} · {formatRelative(unix.date)}</p>
                <CopyRow label="ISO" value={unix.date.toISOString()} />
              </div>
            ) : unixInput ? (
              <span className="text-xs text-destructive">Invalid timestamp</span>
            ) : (
              <span className="text-xs text-muted-foreground">Enter a Unix timestamp</span>
            )}
          </ToolBar>
        </ToolCard>

        <ToolCard minHeight="min-h-0">
          <div className="p-4 border-b border-border/20">
            <p className="text-sm font-medium">ISO → Unix</p>
            <p className="text-xs text-muted-foreground">ISO 8601 date string</p>
          </div>
          <input
            aria-label="ISO date"
            value={isoInput}
            onChange={(e) => { setIsoInput(e.target.value); setEdited(e.target.value); }}
            placeholder="2024-01-01T00:00:00.000Z"
            className="w-full px-6 py-4 bg-transparent font-mono text-sm focus:outline-none"
          />
          <ToolBar>
            {isoDate ? (
              <div className="flex w-full min-w-0 flex-col gap-2 text-xs">
                <CopyRow label="s" value={Math.floor(isoDate.getTime() / 1000).toString()} />
                <CopyRow label="ms" value={isoDate.getTime().toString()} />
                <span className="text-muted-foreground">{formatRelative(isoDate)}</span>
              </div>
            ) : isoInput ? (
              <span className="text-xs text-destructive">Invalid date</span>
            ) : (
              <span className="text-xs text-muted-foreground">Enter ISO date</span>
            )}
          </ToolBar>
        </ToolCard>
      </SplitPanes>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 justify-end">
      <span className="mr-auto shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="break-all text-xs font-mono">{value}</code>
      <CopyButton title={`Copy ${label}`} text={value} size={14} />
    </div>
  );
}
