export type Delimiter = ',' | '\t' | ';';

function* parseRows(text: string, delimiter: Delimiter) {
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === undefined) throw new Error('Unclosed quote in a CSV field.');
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
      closed = false;
    } else if (ch === '\n' || ch === '\r' || ch === undefined) {
      if (row.length || cell.trim() || closed) yield [...row, cell];
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row = [];
      cell = '';
      closed = false;
    } else if (closed) {
      if (ch.trim()) throw new Error('Unexpected text after a closing quote. Check the delimiter.');
    } else if (ch === '"' && !cell) {
      quoted = true;
    } else {
      cell += ch;
    }
  }
}

function escapeCell(value: string, delimiter?: Delimiter): string {
  if ((delimiter ? value.includes(delimiter) : /[,;\t]/.test(value)) || /["\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function coerce(value: string): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  // Keep padded codes and IDs that would lose digits when converted to numbers.
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(value)) {
    const n = Number(value);
    if (!Number.isFinite(n) || (Number.isInteger(n) && !Number.isSafeInteger(n))) return value;
    if (String(n) === value || (n !== 0 && value.replace(/\D/g, '').length <= 15)) return n;
  }
  return value;
}

export function detectDelimiter(text: string): Delimiter {
  // Ignore separators inside quoted headers, including embedded line breaks.
  const counts = { ',': 0, '\t': 0, ';': 0 };
  let quoted = false;
  for (const c of text.replace(/^(?:[ \t]*[\r\n])+/, '')) {
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '\r' || c === '\n') break;
    if (c === ',' || c === ';' || c === '\t') counts[c]++;
  }
  if (counts['\t'] && counts['\t'] >= counts[','] && counts['\t'] >= counts[';']) return '\t';
  return counts[';'] > counts[','] ? ';' : ',';
}

export function csvToJson(text: string, delimiter = detectDelimiter(text)): unknown[] {
  const records = parseRows(text.replace(/^\uFEFF/, ''), delimiter);
  const header = records.next();
  if (header.done) return [];
  const headers = header.value.map((h, index) => h.trim() || `column${index + 1}`);
  if (new Set(headers).size !== headers.length) throw new Error('Column names must be unique. Rename duplicate headers.');
  const result = [];
  for (const cells of records) {
    if (cells.length > headers.length) throw new Error(`Row ${result.length + 2} has more fields than the header. Check the delimiter.`);
    result.push(Object.fromEntries(headers.map((key, i) => [key, coerce(cells[i] ?? '')])));
  }
  return result;
}

function tableData(data: unknown) {
  const rows = Array.isArray(data) ? data : [data];
  if (!rows.every(isRecord)) throw new Error('JSON must be an object or an array containing only objects.');
  const headers = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return { rows, headers };
}

function cellText(row: Record<string, unknown>, key: string): string {
  const value = Object.hasOwn(row, key) ? row[key] : null;
  if (value == null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function jsonToCsv(data: unknown, delimiter: Delimiter = ',', columns?: string[]): string {
  const { rows, headers: keys } = tableData(data);
  const headers = columns ?? keys;
  if (!headers.length) return '';
  return [
    headers.map(h => escapeCell(h)).join(delimiter),
    ...rows.map(row => headers.map(h => escapeCell(cellText(row, h), delimiter)).join(delimiter) || '""'),
  ].join('\n');
}

export function jsonToMarkdownTable(data: unknown): string {
  const { rows, headers } = tableData(data);
  if (!headers.length) return '';
  const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r\n?|\n/g, ' ');
  const header = `| ${headers.map(escape).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map(row => `| ${headers.map(h => escape(cellText(row, h))).join(' | ')} |`).join('\n');
  return `${header}\n${sep}\n${body}`;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
