export interface ParsedCurl {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  query: Record<string, string>;
}

const BROWSER_RESTRICTED_HEADERS = new Set([
  'accept-encoding', 'connection', 'content-length', 'cookie',
  'host', 'origin', 'referer', 'user-agent',
]);

export function curlToBrowserRequest(parsed: ParsedCurl): {
  url: string;
  init: RequestInit;
  omittedHeaders: string[];
} {
  const method = parsed.method.toUpperCase();
  if ((method === 'GET' || method === 'HEAD') && parsed.body !== null) {
    throw new Error(`Browsers cannot send a body with ${method} requests.`);
  }

  const omittedHeaders: string[] = [];
  const headers = Object.fromEntries(Object.entries(parsed.headers).filter(([name]) => {
    if (!BROWSER_RESTRICTED_HEADERS.has(name.toLowerCase())) return true;
    omittedHeaders.push(name);
    return false;
  }));

  return {
    url: parsed.url,
    init: { method, headers, body: parsed.body ?? undefined, credentials: 'omit' },
    omittedHeaders,
  };
}

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;
  let escaped = false;
  let quoted = false;

  const push = () => {
    if (current.length > 0 || quoted) {
      tokens.push(current);
      current = '';
      quoted = false;
    }
  };

  const cleaned = input.replace(/\\\r?\n/g, ' ').trim();

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      if (quote === '"' && !/["`$\\]/.test(cleaned[i + 1])) {
        current += ch;
        continue;
      }
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quoted = true;
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      push();
      continue;
    }
    current += ch;
  }
  if (quote || escaped) throw new Error('Finish the quoted or escaped value.');
  push();
  return tokens;
}

export function parseCurl(input: string): ParsedCurl {
  const tokens = tokenize(input);
  if (tokens.length === 0 || tokens[0].toLowerCase() !== 'curl') {
    throw new Error('Paste a curl command starting with curl');
  }

  let method = 'GET';
  let url = '';
  const headers: Record<string, string> = {};
  let body: string | null = null;
  let methodSet = false;
  let useQuery = false;
  let json = false;

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    const attached = token.match(/^(-[XHduAe])([\s\S]+)$/) ?? token.match(/^(--[\w-]+)=([\s\S]*)$/);
    const t = attached?.[1] ?? token;
    const next = () => {
      const value = attached?.[2] ?? tokens[++i];
      if (value === undefined) throw new Error(`Enter a value for ${t}.`);
      return value;
    };

    if (t === '--url') {
      url = next();
    } else if (t === '-G' || t === '--get') {
      useQuery = true;
    } else if (t === '-I' || t === '--head') {
      method = 'HEAD';
      methodSet = true;
    } else if (t === '-X' || t === '--request') {
      method = next().toUpperCase();
      if (!/^[A-Z][A-Z0-9_-]*$/.test(method)) throw new Error('Enter a valid request method.');
      methodSet = true;
    } else if (t === '-H' || t === '--header') {
      const raw = next();
      const idx = raw.indexOf(':');
      if (idx > 0) {
        headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
      }
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json'].includes(t)) {
      let value = next();
      if (value.startsWith('@') && t !== '--data-raw') throw new Error('Paste the request data in place of the local file reference.');
      if (t === '--data-urlencode') {
        const split = value.indexOf('=');
        value = (split > 0 ? value.slice(0, split + 1) : '') + encodeURIComponent(value.slice(split + 1));
      }
      json ||= t === '--json';
      body = body === null ? value : body + (t === '--json' ? '' : '&') + value;
    } else if (t === '--form' || t.startsWith('-F') || t === '--form-string') {
      throw new Error('Multipart form data is not supported.');
    } else if (t === '-u' || t === '--user') {
      headers['Authorization'] = `Basic ${btoa(next())}`;
    } else if (t === '-A' || t === '--user-agent') {
      headers['User-Agent'] = next();
    } else if (t === '-e' || t === '--referer') {
      headers['Referer'] = next();
    } else if (t.startsWith('-') && !t.startsWith('http')) {
      // skip unknown flags; consume value if it doesn't look like another flag/url
      const peek = tokens[i + 1];
      if (!attached && peek && !peek.startsWith('-') && !/^https?:\/\//i.test(peek)) i++;
    } else if (!url && (t.startsWith('http') || t.startsWith('/') || t.includes('.'))) {
      url = t;
    }
  }

  if (!url) throw new Error('Could not find a URL in the curl command');
  if (useQuery && body !== null) {
    const hash = url.indexOf('#');
    const base = hash < 0 ? url : url.slice(0, hash);
    url = base + (base.includes('?') ? '&' : '?') + body + (hash < 0 ? '' : url.slice(hash));
    body = null;
  }
  if (body !== null) {
    if (!methodSet) method = 'POST';
    const names = Object.keys(headers).map(name => name.toLowerCase());
    if (!names.includes('content-type')) headers['Content-Type'] = json ? 'application/json' : 'application/x-www-form-urlencoded';
    if (json && !names.includes('accept')) headers.Accept = 'application/json';
  }

  const query: Record<string, string> = {};
  try {
    const u = new URL(url);
    u.searchParams.forEach((v, k) => {
      query[k] = v;
    });
  } catch {
    // relative or malformed — leave query empty
  }

  return { method, url, headers, body, query };
}

function headersObjectLiteral(headers: Record<string, string>): string {
  return JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ');
}

function requestOptions(parsed: ParsedCurl): string {
  const opts: string[] = [`  method: '${parsed.method}',`];
  if (Object.keys(parsed.headers).length) {
    opts.push(`  headers: ${headersObjectLiteral(parsed.headers)},`);
  }
  if (parsed.body !== null) {
    opts.push(`  body: ${JSON.stringify(parsed.body)},`);
  }
  return `${JSON.stringify(parsed.url)}, {\n${opts.join('\n')}\n}`;
}

function readResponse(body = 'res', contentType = "res.headers.get('content-type')") {
  return `const text = await ${body}.text();
const data = text.trim() && ${contentType}?.toLowerCase().includes('json') ? JSON.parse(text) : text;`;
}

export function curlToFetch(parsed: ParsedCurl): string {
  return `const res = await fetch(${requestOptions(parsed)});\n${readResponse()}`;
}

export function curlToAxios(parsed: ParsedCurl): string {
  const lines = [`method: '${parsed.method.toLowerCase()}',`, `url: ${JSON.stringify(parsed.url)},`];
  if (Object.keys(parsed.headers).length) {
    lines.push(`headers: ${headersObjectLiteral(parsed.headers)},`);
  }
  if (parsed.body !== null) {
    lines.push(`data: ${JSON.stringify(parsed.body)},`);
  }
  return `import axios from 'axios';\n\nconst { data } = await axios({\n  ${lines.join('\n  ')}\n});`;
}

export function curlToPython(parsed: ParsedCurl): string {
  // Preserve the original bytes, including JSON true, false and null (invalid Python literals).
  const lines = [
    'import requests',
    '',
    `url = ${JSON.stringify(parsed.url)}`,
    `headers = ${JSON.stringify(parsed.headers, null, 4)}`,
  ];
  if (parsed.body !== null) lines.push(`payload = ${JSON.stringify(parsed.body)}.encode("utf-8")`);
  lines.push(`res = requests.request("${parsed.method}", url, headers=headers${parsed.body !== null ? ', data=payload' : ''})`);
  lines.push("print(res.json() if res.content.strip() and 'json' in res.headers.get('content-type', '').lower() else res.text)");
  return lines.join('\n');
}

export function curlToUndici(parsed: ParsedCurl): string {
  return `import { request } from 'undici';\n\nconst { statusCode, headers, body } = await request(${requestOptions(parsed)});\n${readResponse('body', "String(headers['content-type'])")}\nconsole.log(statusCode, data);`;
}

export function curlToReactQuery(parsed: ParsedCurl, kind: 'query' | 'mutation'): string {
  const fetchBody = curlToFetch(parsed);
  if (kind === 'query') {
    return `import { useQuery } from '@tanstack/react-query';\n\nexport function useApi() {\n  return useQuery({\n    queryKey: [${JSON.stringify(parsed.url)}],\n    queryFn: async () => {\n${fetchBody.split('\n').map((l) => `      ${l}`).join('\n')}\n      return data;\n    },\n  });\n}`;
  }
  return `import { useMutation } from '@tanstack/react-query';\n\nexport function useApiMutation() {\n  return useMutation({\n    mutationFn: async () => {\n${fetchBody.split('\n').map((l) => `      ${l}`).join('\n')}\n      return data;\n    },\n  });\n}`;
}

export function curlToRnFetch(parsed: ParsedCurl): string {
  return `// React Native / Expo\nconst res = await fetch(${requestOptions(parsed)});\nif (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n${readResponse()}\nreturn data;`;
}
