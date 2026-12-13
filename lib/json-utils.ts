export interface JsonStats {
  lines: number;
  chars: number;
  size: number;
  minSize: number;
  compression: number;
  keys: number;
  arrays: number;
  depth: number;
  isLarge?: boolean;
}

export interface ParseError {
  message: string;
  line?: number;
  column?: number;
  position?: number;
}

export function getLineColumn(text: string, position: number): { line: number; column: number } {
  const before = text.slice(0, position);
  const lines = before.split('\n');
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

export function parseJsonError(json: string, err: unknown): ParseError {
  const message = err instanceof Error ? err.message : String(err);
  const posMatch = message.match(/position\s+(\d+)/i);
  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);

  if (lineColMatch) {
    return {
      message,
      line: parseInt(lineColMatch[1], 10),
      column: parseInt(lineColMatch[2], 10),
    };
  }

  if (posMatch) {
    const position = parseInt(posMatch[1], 10);
    const { line, column } = getLineColumn(json, position);
    return { message, position, line, column };
  }

  return { message };
}

export function parseJson(json: string): { ok: true; data: unknown } | { ok: false; error: ParseError } {
  try {
    return { ok: true, data: JSON.parse(json) };
  } catch (err) {
    return { ok: false, error: parseJsonError(json, err) };
  }
}

export function countKeys(obj: unknown): number {
  if (typeof obj !== 'object' || obj === null) return 0;
  let count = 0;
  for (const key of Object.keys(obj)) {
    count++;
    count += countKeys((obj as Record<string, unknown>)[key]);
  }
  return count;
}

export function countArrays(obj: unknown): number {
  if (typeof obj !== 'object' || obj === null) return 0;
  let count = Array.isArray(obj) ? 1 : 0;
  for (const key of Object.keys(obj)) {
    count += countArrays((obj as Record<string, unknown>)[key]);
  }
  return count;
}

export function getDepth(obj: unknown, depth = 0): number {
  if (typeof obj !== 'object' || obj === null) return depth;
  let maxDepth = depth;
  for (const key of Object.keys(obj)) {
    maxDepth = Math.max(maxDepth, getDepth((obj as Record<string, unknown>)[key], depth + 1));
  }
  return maxDepth;
}

export function computeStats(json: string, parsed: unknown): JsonStats {
  const formatted = JSON.stringify(parsed, null, 2);
  const minified = JSON.stringify(parsed);
  return {
    lines: formatted.split('\n').length,
    chars: json.length,
    size: new Blob([formatted]).size,
    minSize: new Blob([minified]).size,
    compression: json.length > 0 ? Math.round(((json.length - minified.length) / json.length) * 100) : 0,
    keys: countKeys(parsed),
    arrays: countArrays(parsed),
    depth: getDepth(parsed),
  };
}

export function computeLightweightStats(json: string): JsonStats {
  return {
    lines: 0,
    chars: json.length,
    size: json.length,
    minSize: 0,
    compression: 0,
    keys: 0,
    arrays: 0,
    depth: 0,
    isLarge: true,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function parseJsonPath(path: string): (string | number)[] {
  return parseJsonPathQuery(path).map(segment => {
    if (segment === WILDCARD) throw new Error('Use a specific path without wildcards.');
    return segment;
  });
}

export function deleteAtPath(data: unknown, path: string): unknown {
  if (path === '$') return data;

  const segments = parseJsonPath(path);
  if (segments.length === 0) return data;

  const clone = structuredClone(data);
  let parent: unknown = clone;

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, seg)) return data;
    parent = (parent as Record<string, unknown>)[seg];
  }

  const last = segments[segments.length - 1];
  if (typeof last === 'number' && Array.isArray(parent)) {
    parent.splice(last, 1);
  } else if (typeof last === 'string' && parent !== null && typeof parent === 'object' && !Array.isArray(parent)) {
    delete (parent as Record<string, unknown>)[last];
  }

  return clone;
}

export interface JsonPathMatch {
  path: string;
  value: unknown;
}

const WILDCARD = Symbol('wildcard');
type JsonPathSegment = string | number | typeof WILDCARD;

export function formatJsonPathSegment(parent: string, segment: string | number): string {
  if (typeof segment === 'number') return `${parent}[${segment}]`;
  return /^[A-Za-z_$][\w$]*$/.test(segment)
    ? `${parent}.${segment}`
    : `${parent}[${JSON.stringify(segment)}]`;
}

function parseJsonPathQuery(query: string): JsonPathSegment[] {
  const source = query.trim();
  if (!source.startsWith('$')) throw new Error('Query must start with $');

  const segments: JsonPathSegment[] = [];
  let index = 1;

  while (index < source.length) {
    if (source[index] === '.') {
      index++;
      if (source[index] === '*') {
        segments.push(WILDCARD);
        index++;
        continue;
      }
      const match = source.slice(index).match(/^[A-Za-z_$][\w$]*/);
      if (!match) throw new Error(`Expected a property at character ${index + 1}`);
      segments.push(match[0]);
      index += match[0].length;
      continue;
    }

    if (source[index] === '[') {
      // Quoted property names may themselves contain ] or an escaped quote.
      const bracket = source.slice(index).match(/^\[\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\d+|\*)\s*\]/);
      if (!bracket) throw new Error('Use an index, *, or a quoted property name inside [].');
      const content = bracket[1];
      if (content === '*') {
        segments.push(WILDCARD);
      } else if (/^\d+$/.test(content)) {
        segments.push(Number(content));
      } else if (content.startsWith('"') && content.endsWith('"')) {
        try {
          segments.push(JSON.parse(content));
        } catch {
          throw new Error('Invalid quoted property name');
        }
      } else {
        segments.push(content.slice(1, -1).replace(/\\(['\\])/g, '$1'));
      }
      index += bracket[0].length;
      continue;
    }

    throw new Error(`Unexpected character ${source[index]}`);
  }

  return segments;
}

export function queryJsonPath(data: unknown, query: string, maxMatches = 100): JsonPathMatch[] {
  const segments = parseJsonPathQuery(query);
  const matches: JsonPathMatch[] = [];

  // Limit completed matches only. A nested field may first occur after the
  // hundredth array entry, even when the query returns a single value.
  function visit(value: unknown, path: string, depth: number) {
    if (matches.length >= maxMatches) return;
    if (depth === segments.length) {
      matches.push({ path, value });
      return;
    }
    if (value === null || typeof value !== 'object') return;
    const segment = segments[depth];
    const child = (key: number | string) => {
      visit((value as Record<string, unknown>)[key], formatJsonPathSegment(path, key), depth + 1);
    };
    if (segment === WILDCARD) {
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue;
        child(Array.isArray(value) ? Number(key) : key);
        if (matches.length >= maxMatches) break;
      }
    } else if (Array.isArray(value) === (typeof segment === 'number') && Object.hasOwn(value, segment)) {
      child(segment);
    }
  }

  visit(data, '$', 0);
  return matches;
}

export interface JsonRepairResult {
  text: string;
  changes: string[];
}

function normalizeInvalidEscapes(source: string): string {
  return source.replace(/\\([^"\\/bfnrtu])/g, (_, character: string) =>
    /[_*#[\]()!+.-]/.test(character) ? character : `\\\\${character}`
  );
}

function decodeHtmlEntities(source: string): string {
  return source
    .replace(/&#(?:x([\da-f]+)|(\d+));/gi, (entity, hex?: string, decimal?: string) => {
      const codePoint = Number.parseInt(hex ?? decimal ?? '', hex ? 16 : 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
    })
    .replace(/&nbsp;/gi, ' ');
}

function stripJsonComments(source: string): string {
  let output = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quote) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      output += character;
    } else if (character === '/' && source[index + 1] === '/') {
      while (index < source.length && source[index] !== '\n') index++;
      output += source[index] ?? '';
    } else if (character === '/' && source[index + 1] === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index++;
      index++;
    } else {
      output += character;
    }
  }
  return output;
}

function replaceSingleQuotedStrings(source: string): string {
  let output = '';
  let doubleQuoted = false;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (doubleQuoted) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') doubleQuoted = false;
      continue;
    }
    if (character === '"') {
      doubleQuoted = true;
      output += character;
      continue;
    }
    if (character !== "'") {
      output += character;
      continue;
    }

    let value = '';
    let closed = false;
    for (index++; index < source.length; index++) {
      const next = source[index];
      if (next === '\\' && index + 1 < source.length) {
        const escapedCharacter = source[++index];
        value += escapedCharacter === "'" ? "'" : `\\${escapedCharacter}`;
      } else if (next === "'") {
        closed = true;
        break;
      } else {
        value += next;
      }
    }
    output += closed ? JSON.stringify(value) : `'${value}`;
  }
  return output;
}

function quoteBareKeys(source: string): string {
  let output = '';
  let quote: '"' | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quote) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"') {
      quote = character;
      output += character;
      continue;
    }
    if (character !== '{' && character !== ',') {
      output += character;
      continue;
    }

    output += character;
    const whitespaceStart = index + 1;
    let cursor = whitespaceStart;
    while (/\s/.test(source[cursor] ?? '')) cursor++;
    const keyMatch = source.slice(cursor).match(/^[A-Za-z_$][\w$-]*/);
    if (!keyMatch) continue;
    const key = keyMatch[0];
    const afterKey = cursor + key.length;
    let afterWhitespace = afterKey;
    while (/\s/.test(source[afterWhitespace] ?? '')) afterWhitespace++;
    if (source[afterWhitespace] !== ':') continue;

    output += source.slice(whitespaceStart, cursor);
    output += JSON.stringify(key);
    output += source.slice(afterKey, afterWhitespace);
    index = afterWhitespace - 1;
  }
  return output;
}

function normalizePythonLiterals(source: string): string {
  let output = '';
  let quote: '"' | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quote) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"') {
      quote = character;
      output += character;
      continue;
    }
    const literal = source.slice(index).match(/^(True|False|None)\b/);
    if (literal) {
      output += literal[1] === 'True' ? 'true' : literal[1] === 'False' ? 'false' : 'null';
      index += literal[1].length - 1;
    } else {
      output += character;
    }
  }
  return output;
}

function removeTrailingCommas(source: string): string {
  let output = '';
  let quote: '"' | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quote) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"') {
      quote = character;
      output += character;
      continue;
    }
    if (character === ',') {
      let cursor = index + 1;
      while (/\s/.test(source[cursor] ?? '')) cursor++;
      if (cursor === source.length || source[cursor] === '}' || source[cursor] === ']') continue;
    }
    output += character;
  }
  return output;
}

function wrapRootObjects(source: string): string {
  const content = source.trim().replace(/,\s*$/, '');
  if (!content.startsWith('{') || !content.endsWith('}')) return source;

  try {
    JSON.parse(content);
    return source;
  } catch {
    const candidate = `[${content}]`;
    try {
      JSON.parse(candidate);
      return candidate;
    } catch {
      return source;
    }
  }
}

function restoreMissingRootBrace(source: string): string {
  const content = source.trim();
  if (!content) return source;
  for (const candidate of [`{${content}`, `${content}}`, `{${content}}`]) {
    try {
      JSON.parse(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  return source;
}

const JSON_TOKENS = /"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:"]+/g;

// Complete a clipped response only after a whole value. Never guess a missing
// string, number or property value. The result must still pass JSON.parse.
function closeContainers(source: string): string {
  if (!/^\s*[\[{]/.test(source) || /[{:,\[]\s*$/.test(source)) return source;
  const expected: string[] = [];
  for (const [token] of source.matchAll(JSON_TOKENS)) {
    if (token === '{') expected.push('}');
    if (token === '[') expected.push(']');
    if ((token === '}' || token === ']') && expected.pop() !== token) return source;
  }
  return source + expected.reverse().join('');
}

const unwrapMarkdownLinks = (value: string) => value.replace(/\[(https?:\/\/[^\]\r\n]+)\]\((https?:\/\/[^)\r\n]+)\)/g, '$2');

export function repairJson(source: string, structuralOnly = false): JsonRepairResult {
  const stages: { label: string; apply: (value: string) => string }[] = [
    { label: 'removed a byte-order mark', apply: (value) => value.replace(/^\uFEFF/, '') },
    { label: 'removed Markdown code fences', apply: (value) => value.replace(/^\s*```(?:json)?\s*$/gim, '') },
    { label: 'decoded HTML entities', apply: decodeHtmlEntities },
    { label: 'normalized invalid escapes', apply: normalizeInvalidEscapes },
    { label: 'unwrapped Markdown links', apply: unwrapMarkdownLinks },
    { label: 'removed comments', apply: stripJsonComments },
    { label: 'converted single-quoted strings', apply: replaceSingleQuotedStrings },
    { label: 'quoted bare property names', apply: quoteBareKeys },
    { label: 'normalized Python literals', apply: normalizePythonLiterals },
    { label: 'removed trailing commas', apply: removeTrailingCommas },
    { label: 'closed open arrays and objects', apply: closeContainers },
    { label: 'restored a missing root brace', apply: restoreMissingRootBrace },
    { label: 'wrapped root objects in an array', apply: wrapRootObjects },
  ];

  const changes: string[] = [];
  let text = source;
  for (const stage of stages) {
    if (structuralOnly && [decodeHtmlEntities, normalizeInvalidEscapes, unwrapMarkdownLinks].includes(stage.apply)) continue;
    const next = stage.apply(text);
    if (next !== text) changes.push(stage.label);
    text = next;
  }
  return { text, changes };
}

export function parseJsonWithRepair(json: string) {
  const parsed = parseJson(json);
  if (parsed.ok) return { ...parsed, text: json, changes: [] as string[] };

  // Try structural edits first. A trailing comma should never change HTML
  // entities or Markdown links inside otherwise valid strings.
  for (const structuralOnly of [true, false]) {
    const repair = repairJson(json, structuralOnly);
    if (!repair.changes.length) continue;
    const repaired = parseJson(repair.text);
    if (repaired.ok) return { ...repaired, ...repair };
  }
  return parsed;
}

function mapJson(value: unknown, mapper: (key: string, value: unknown) => [string, unknown] | null): unknown {
  if (Array.isArray(value)) return value.map((item) => mapJson(item, mapper));
  if (value !== null && typeof value === 'object') {
    const entries: [string, unknown][] = [];
    for (const [key, child] of Object.entries(value)) {
      const mapped = mapper(key, child);
      if (!mapped) continue;
      if (mapped[0] !== key && Object.hasOwn(value, mapped[0])) {
        throw new Error(`Cannot rename “${key}”. “${mapped[0]}” already exists.`);
      }
      entries.push([mapped[0], mapJson(mapped[1], mapper)]);
    }
    return Object.fromEntries(entries);
  }
  return value;
}

export function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => [key, sortJsonKeys(child)]));
  }
  return value;
}

export function flattenJson(value: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const visit = (current: unknown, path: string) => {
    if (Array.isArray(current)) {
      if (current.length === 0) result[path] = [];
      current.forEach((item, index) => visit(item, formatJsonPathSegment(path, index)));
    } else if (current !== null && typeof current === 'object') {
      const entries = Object.entries(current);
      if (entries.length === 0) result[path] = {};
      entries.forEach(([key, item]) => visit(item, formatJsonPathSegment(path, key)));
    } else {
      result[path] = current;
    }
  };
  visit(value, '$');
  return result;
}

export function unflattenJson(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Unflatten expects an object whose keys are JSONPath values');
  }

  const entries = Object.entries(value);
  if (!entries.length) return {};
  if (Object.hasOwn(value, '$')) {
    if (entries.length > 1) throw new Error('A root value cannot be combined with other paths.');
    return entries[0][1];
  }

  const container = (key: string | number) => typeof key === 'number' ? [] : {};
  const root = container(parseJsonPath(entries[0][0])[0]);
  // Only descend into containers created here, never into an input value.
  const branches = new Set<unknown>([root]);
  for (const [path, item] of entries) {
    const segments = parseJsonPath(path);
    let current = root as Record<string, unknown>;
    for (const [index, key] of segments.entries()) {
      const last = index === segments.length - 1;
      if (Array.isArray(current) !== (typeof key === 'number') || (typeof key === 'number' && key >= entries.length)) {
        throw new Error(`Inconsistent object or array index at ${path}`);
      }
      if (Object.hasOwn(current, key)) {
        if (last || !branches.has(current[key])) throw new Error(`Overlapping paths at ${path}`);
      } else {
        const next = last ? item : container(segments[index + 1]);
        Object.defineProperty(current, key, { value: next, enumerable: true, writable: true, configurable: true });
        if (!last) branches.add(next);
      }
      current = current[key] as Record<string, unknown>;
    }
  }
  return root;
}

export function extractRootArrayFields(value: unknown, fields: string[]): unknown {
  if (!Array.isArray(value)) throw new Error('Extract fields works on a root array');
  const selected = fields.map((field) => field.trim()).filter(Boolean);
  if (selected.length === 0) throw new Error('Enter at least one field name');
  return value.map((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(selected
      .filter(field => Object.hasOwn(item, field))
      .map(field => [field, (item as Record<string, unknown>)[field]]));
  });
}

export function renameJsonKey(value: unknown, from: string, to: string): unknown {
  if (!from.trim() || !to.trim()) throw new Error('Enter both the current and new key names');
  return mapJson(value, (key, child) => [key === from.trim() ? to.trim() : key, child]);
}

export function removeJsonKey(value: unknown, keyToRemove: string): unknown {
  if (!keyToRemove.trim()) throw new Error('Enter a key name to remove');
  return mapJson(value, (key, child) => (key === keyToRemove.trim() ? null : [key, child]));
}

// Compare the decimal digits so 1.00 and 1e0 can still use the object views,
// while an ID that JavaScript would round is kept in source view.
function decimalParts(token: string) {
  const [mantissa, exponent] = token.split(/[eE]/);
  const [integer, fraction = ''] = mantissa.split('.');
  const digits = (integer + fraction).replace(/^-?0*/, '');
  if (!digits) return '0';
  const scale = Number(exponent ?? 0) + digits.length - fraction.length;
  let end = digits.length;
  while (digits[end - 1] === '0') end--;
  return digits.slice(0, end) + 'e' + scale;
}

function losesPrecision(token: string) {
  const value = Number(token);
  if (!Number.isFinite(value) || Object.is(value, -0)) return true;
  const canonical = String(value);
  return token !== canonical && decimalParts(token) !== decimalParts(canonical);
}

// Change only whitespace between tokens. A round trip through JSON.stringify
// drops duplicate keys, reorders integer keys and can round long IDs.
export function formatJsonSource(source: string, indent: number, repair = false) {
  const result = repair ? parseJsonWithRepair(source) : { ...parseJson(source), text: source, changes: [] };
  if (!result.ok) return result;
  const input = result.text;
  let text = '';
  let last = '';
  let depth = 0;
  let maxDepth = 0;
  let keys = 0;
  let arrays = 0;
  let warning = '';
  let compactLength = 0;
  const keySets: Set<string>[] = [];
  const line = () => indent ? '\n' + ' '.repeat(depth * indent) : '';
  for (const match of input.matchAll(JSON_TOKENS)) {
    const word = match[0];
    compactLength += word.length;
    if (word === ']' || word === '}') {
      if (word === '}') keySets.pop();
      depth--;
      if (last !== '[' && last !== '{') text += line();
    } else if (last === '[' || last === '{' || last === ',') {
      text += line();
    }
    if (word === '{' || word === '[') {
      if (word === '{') keySets.push(new Set());
      else arrays++;
      maxDepth = Math.max(maxDepth, ++depth);
    } else if (word === ':') {
      keys++;
      const key = JSON.parse(last) as string;
      const seen = keySets[keySets.length - 1];
      if (seen.has(key)) warning = 'Duplicate keys preserved';
      seen.add(key);
    } else if (!warning && /^[-\d]/.test(word) && losesPrecision(word)) {
      warning = 'Original number precision preserved';
    }
    text += word === ':' && indent ? ': ' : word;
    last = word;
    if (text.length > 8_000_000 || (indent && depth > 500)) {
      return { ok: false as const, error: { message: 'Formatted output would be too large. Source kept.' } as ParseError };
    }
  }
  return {
    ok: true as const, text, data: result.data, warning, depth: maxDepth, keys, arrays,
    compactLength, changes: result.changes,
  };
}
