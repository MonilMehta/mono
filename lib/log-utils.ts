export type LogLevel = 'error' | 'warn' | 'info' | 'debug' | 'other';

export interface LogEntry {
  raw: string;
  line: number;
  timestamp: string | null;
  level: LogLevel;
  message: string;
  json: unknown | null;
  stack: string | null;
}

const TS_RE =
  /(?:^|\s|\[)(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?|\d{2}:\d{2}:\d{2}(?:\.\d+)?|\d{10,13})\b/;

const LEVEL_RE = /\b(ERROR|WARN(?:ING)?|INFO|DEBUG|FATAL|TRACE)\b/i;

function detectLevel(line: string): LogLevel {
  if (/^\s*\w+Error:/.test(line)) return 'error';
  const m = line.match(LEVEL_RE);
  if (!m) return 'other';
  const l = m[1].toUpperCase();
  if (l === 'ERROR' || l === 'FATAL') return 'error';
  if (l === 'WARN' || l === 'WARNING') return 'warn';
  if (l === 'INFO') return 'info';
  if (l === 'DEBUG' || l === 'TRACE') return 'debug';
  return 'other';
}

function extractJson(line: string): { json: unknown | null; rest: string } {
  // Try complete containers only, skipping prefixes such as [INFO] and [worker].
  let start = 0, depth = 0, quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (depth === 0) {
      if (char !== '{' && char !== '[') continue;
      start = i;
    }
    if (quoted && char === '\\') { i++; continue; }
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === '[' || char === '{') depth++;
    if (char !== ']' && char !== '}') continue;
    if (--depth !== 0) continue;
    try {
      const json = JSON.parse(line.slice(start, i + 1));
      return { json, rest: (line.slice(0, start) + line.slice(i + 1)).trim() };
    } catch {
      // A bracketed label may precede the actual payload.
    }
  }
  return { json: null, rest: line };
}

function extractStack(lines: string[], start: number): { stack: string | null; consumed: number } {
  const stackLines: string[] = [];
  let i = start;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*at\s+/.test(l) || /^\s*[-]{3}/.test(l) || (/^\s*\S+:\d+:\d+\)?$/.test(l) && !TS_RE.test(l))) {
      stackLines.push(l);
      i++;
    } else {
      break;
    }
  }
  return {
    stack: stackLines.length ? stackLines.join('\n') : null,
    consumed: stackLines.length,
  };
}

export function parseLogs(text: string): LogEntry[] {
  const lines = text.split(/\r?\n/);
  const entries: LogEntry[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) {
      i++;
      continue;
    }

    const { json, rest } = extractJson(raw);
    const fields = (json ?? {}) as Record<string, unknown>;
    const time = fields.timestamp ?? fields.time;
    const timestamp = rest.match(TS_RE)?.[1] ?? (typeof time === 'string' || typeof time === 'number' ? String(time) : null);
    const prefixLevel = detectLevel(rest);
    const level = prefixLevel === 'other' ? detectLevel(String(fields.level ?? fields.severity ?? '')) : prefixLevel;
    const { stack, consumed } = extractStack(lines, i + 1);

    let message = rest
      .replace(TS_RE, '')
      .replace(LEVEL_RE, '')
      .replace(/^[\s\[\]|:.-]+/, '')
      .trim();
    if (!message && json) {
      const detail = fields.message ?? fields.msg ?? fields.error;
      message = typeof detail === 'string' ? detail : '(json payload)';
    }

    entries.push({
      raw: stack ? [raw, ...lines.slice(i + 1, i + 1 + consumed)].join('\n') : raw,
      line: i + 1,
      timestamp,
      level,
      message: message || raw.trim(),
      json,
      stack,
    });
    i += 1 + consumed;
  }

  return entries;
}

export function groupErrors(entries: LogEntry[]): { message: string; count: number; lines: number[] }[] {
  const map = new Map<string, { message: string; count: number; lines: number[] }>();
  for (const e of entries.filter((x) => x.level === 'error')) {
    const key = e.message === '(json payload)' ? e.raw : e.message;
    const existing = map.get(key);
    if (existing) {
      existing.count++;
      existing.lines.push(e.line);
    } else {
      map.set(key, { message: e.message, count: 1, lines: [e.line] });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}
