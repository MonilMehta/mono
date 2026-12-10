import type { ToolId } from './tools-registry';

export type ToolInput = { text?: string; file?: File; name?: string };
export type ToolProps = { initial?: ToolInput; openTool?: (tool: ToolId, input: ToolInput) => void };

export function detectText(text: string, name = ''): ToolId {
  const sample = text.trim().slice(0, 8192);
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'json') return 'json';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (ext === 'log') return 'log';
  if (ext === 'svg' || /^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(sample)) return 'svg';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (/^curl\s/i.test(sample)) return 'curl';
  if (/^https?:\/\/\S+$/i.test(sample)) return 'url';
  if (/^eyJ[\w-]+\.eyJ[\w-]+\.[\w-]*$/.test(sample)) return 'base64';
  if (/^(?:\d{10}|\d{13})$/.test(sample) || /^\d{4}-\d\d-\d\dT\d\d:/.test(sample)) return 'timestamp';
  if (/^(?:\[?(?:ERROR|WARN|INFO|DEBUG)\]?[:\s]|\w*Error:)/m.test(sample)) return 'log';
  if (sample.startsWith('{') || /^\[\s*(?:[\[\]{"\d-]|null\b|true\b|false\b|$)/.test(sample)) return 'json';
  const lines = sample.split(/\r?\n/, 4).filter(Boolean);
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
  const isText = svg || file.type.startsWith('text/') || /json|javascript|xml/.test(file.type) || /^(json|md|markdown|txt|csv|tsv|log|xml|ya?ml|js|ts|css|html|sh)$/.test(ext);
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
