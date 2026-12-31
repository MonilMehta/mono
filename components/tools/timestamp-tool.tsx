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
    <div className="space-y-3">
      <ToolCard className="time-now" minHeight="min-h-0">
        {now ? <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div>
            <p className="time-big"><RollingDigits value={now.toLocaleTimeString('en-GB')} /></p>
            <p className="mt-3 text-[15px]">{now.toLocaleDateString()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          </div>
          <div className="min-w-[min(100%,340px)] space-y-2">
            <CopyRow label="Unix (s)" value={Math.floor(now.getTime() / 1000).toString()} />
            <CopyRow label="Unix (ms)" value={now.getTime().toString()} />
            <CopyRow label="ISO" value={now.toISOString()} />
          </div>
        </div> : <div className="min-h-28 text-sm text-muted-foreground">Reading local time…</div>}
      </ToolCard>

      <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ToolCard minHeight="min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-5">
            <h2 className="tool-title">Unix → Human</h2>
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
            className="w-full bg-transparent px-6 pb-8 pt-7 font-mono text-[clamp(18px,2vw,26px)] tracking-[-0.04em] focus:outline-none"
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
          <div className="px-6 pt-5">
            <h2 className="tool-title">ISO → Unix</h2>
          </div>
          <input
            aria-label="ISO date"
            value={isoInput}
            onChange={(e) => { setIsoInput(e.target.value); setEdited(e.target.value); }}
            placeholder="2024-01-01T00:00:00.000Z"
            className="w-full bg-transparent px-6 pb-8 pt-7 font-mono text-[clamp(18px,2vw,26px)] tracking-[-0.04em] focus:outline-none"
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
      <span className="mr-auto shrink-0 text-[13px]">{label}</span>
      <code className="break-all text-[14px] font-mono">{value}</code>
      <CopyButton title={`Copy ${label}`} text={value} size={14} />
    </div>
  );
}
