import type { ToolId } from './tools-registry';

export type ToolInput = {
  text?: string; file?: File; name?: string; compare?: string;
  /** The Desk card this came from. Edits go back to it. */
  work?: string;
};
export type ToolProps = { initial?: ToolInput; openTool?: (tool: ToolId, input: ToolInput) => void };

export function isJwtText(text: string) {
  return /^(?:Bearer\s+)?eyJ[\w-]*\.[\w-]+\.[\w-]*$/i.test(text.trim());
}

export function detectText(text: string, name = ''): ToolId {
  const sample = text.trim().slice(0, 8192);
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'json') return 'json';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (ext === 'log' || ext === 'jsonl' || ext === 'ndjson') return 'log';
  if (ext === 'svg' || /^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(sample)) return 'svg';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (/^curl\s/i.test(sample)) return 'curl';
  if (/^https?:\/\/\S+$/i.test(sample)) return 'url';
  if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(sample)) return 'color';
  if (isJwtText(text)) return 'base64';
  if (/^-?(?:\d{10}|\d{13})(?:\.\d+)?$/.test(sample)
    || /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/i.test(sample)) return 'timestamp';
  if (/^(?:\[?[\d:T.+Z-]{8,}\]?\s+)?(?:\[?(?:ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|FATAL)\]?(?:[:\s]|$)|\w*Error:)/im.test(sample)
    || /^\{[^\n]*\}\s*\n\s*\{/.test(sample)) return 'log';
  if (/^(?:\u0060{3}(?:json)?\s*)?(?:\{|\[\s*(?:[\[\]{"'\d-]|null\b|true\b|false\b|$))/i.test(sample)
    || /^"[^"\n]+"\s*:\s*[\[{]/.test(sample)) return 'json';
  // Ignore separators and line breaks inside quoted CSV fields.
  const lines = sample.replace(/"(?:[^"]|"")*"/g, '""').split(/\r?\n/, 4).filter(Boolean);
  if (lines.length > 1 && [',', '\t', ';'].some(delimiter => {
    const columns = lines[0].split(delimiter).length;
    return columns > 1 && lines.slice(1).every(line => line.split(delimiter).length === columns);
  })) return 'csv';
  if (sample === 'null' || sample === 'true' || sample === 'false' || /^"(?:[^"\\]|\\.)*"$/.test(sample) || /^-?\d+(?:\.\d+)?$/.test(sample)) return 'json';
  return 'markdown';
}

export async function routeFile(file: File): Promise<{ tool: ToolId; input: ToolInput }> {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const svg = ext === 'svg' || file.type === 'image/svg+xml';
  if (!svg && (file.type.startsWith('image/') || /^(png|jpe?g|webp|avif|gif|bmp|ico)$/.test(ext))) return { tool: 'image', input: { file } };
  const isText = svg || file.type.startsWith('text/') || /json|javascript|xml/.test(file.type) || /^(json|jsonl|ndjson|md|markdown|txt|csv|tsv|log|xml|ya?ml|js|ts|css|html|sh)$/.test(ext);
  if (!isText && file.type && file.type !== 'application/octet-stream') return { tool: 'checksum', input: { file } };
  if (!isText) {
    const prefix = new Uint8Array(await file.slice(0, 2048).arrayBuffer());
    if (prefix.some(byte => byte < 9 || (byte > 13 && byte < 32))) return { tool: 'checksum', input: { file } };
    try { new TextDecoder('utf-8', { fatal: true }).decode(prefix, { stream: true }); }
    catch { return { tool: 'checksum', input: { file } }; }
  }
  const text = await file.text();
  return { tool: detectText(text, name), input: { text, name } };
}
