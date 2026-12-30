// Compares JSON as data. Key order and formatting never count as changes, numbers
// are compared digit by digit so long IDs stay exact, and every change keeps its
// position in both sources so the editors can point at it.

export type Side = { from: number; to: number; text: string };
export type JsonChange = {
  kind: 'changed' | 'added' | 'removed' | 'reordered';
  path: string;
  before?: Side;
  after?: Side;
};
export type JsonComparison = { changes: JsonChange[]; truncated: boolean; duplicateKeys: boolean };

type Entry = { from: number; node: Node };
type Node = {
  from: number;
  to: number;
  // Equal values share an ID across both documents, whatever their key order.
  id: number;
  // Set for strings and numbers, so list items can be matched by their own ID field.
  identity?: string;
  entries?: Map<string, Entry>;
  items?: Node[];
};

const MAX_DEPTH = 1000;
const MAX_CHANGES = 5000;
const MAX_ALIGNMENT_CELLS = 4_000_000;
const IDENTITY_KEYS = ['id', '_id', 'uuid', 'key', 'slug', 'name'];

function canonicalNumber(token: string) {
  const [, sign, integer, fraction = '', exponent = '0'] = token.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([-+]?\d+))?$/)!;
  const digits = integer + fraction;
  let end = digits.length;
  while (end && digits[end - 1] === '0') end--;
  const significant = digits.slice(0, end);
  const value = significant.replace(/^0+/, '');
  if (!value) return '0';
  return `${sign}${value}e${BigInt(exponent) + BigInt(digits.length - end - fraction.length)}`;
}

/** Reads JSON that has already been validated, keeping the position of every value. */
function readJson(source: string, intern: (signature: string) => number) {
  let at = 0;
  let duplicateKeys = false;

  function skipSpace() {
    while (at < source.length && source.charCodeAt(at) <= 32) at++;
  }

  function readString() {
    const from = at++;
    while (source[at] !== '"') at += source[at] === '\\' ? 2 : 1;
    return JSON.parse(source.slice(from, ++at)) as string;
  }

  function readValue(depth: number): Node {
    if (depth > MAX_DEPTH) throw new Error('This JSON is nested too deeply to compare.');
    skipSpace();
    const from = at;
    const char = source[at];
    if (char === '{') {
      const entries = new Map<string, Entry>();
      at++;
      for (skipSpace(); source[at] !== '}'; skipSpace()) {
        if (source[at] === ',') { at++; skipSpace(); }
        const keyFrom = at;
        const key = readString();
        skipSpace();
        at++; // colon
        if (entries.has(key)) duplicateKeys = true;
        entries.set(key, { from: keyFrom, node: readValue(depth + 1) });
      }
      at++;
      const signature = [...entries].map(([key, { node }]) => `${JSON.stringify(key)}:${node.id}`).sort().join();
      return { from, to: at, id: intern(`{${signature}`), entries };
    }
    if (char === '[') {
      const items: Node[] = [];
      at++;
      for (skipSpace(); source[at] !== ']'; skipSpace()) {
        if (source[at] === ',') at++;
        items.push(readValue(depth + 1));
      }
      at++;
      return { from, to: at, id: intern(`[${items.map(item => item.id).join()}`), items };
    }
    if (char === '"') {
      const identity = JSON.stringify(readString());
      return { from, to: at, id: intern(identity), identity };
    }
    while (at < source.length && !/[\s,\]}]/.test(source[at])) at++;
    const token = source.slice(from, at);
    if (!/^[-\d]/.test(token)) return { from, to: at, id: intern(token) };
    const identity = canonicalNumber(token);
    return { from, to: at, id: intern(identity), identity };
  }

  const root = readValue(0);
  return { root, duplicateKeys };
}

/** The first field that names every item on both sides exactly once, with at least one in common. */
function identityKey(before: Node[], after: Node[]) {
  if (!before.length || !after.length) return;
  const idsBy = (items: Node[], key: string) => {
    const ids = new Set<string>();
    for (const item of items) {
      const id = item.entries?.get(key)?.node.identity;
      if (id === undefined || ids.has(id)) return;
      ids.add(id);
    }
    return ids;
  };
  return IDENTITY_KEYS.find(key => {
    const left = idsBy(before, key);
    const right = left && idsBy(after, key);
    return right && [...left].some(id => right.has(id));
  });
}

/** Pairs equal items in order. Items left between two pairs are the ones that changed. */
function alignEqual(before: Node[], after: Node[]): [number, number][] {
  let start = 0;
  let endA = before.length;
  let endB = after.length;
  while (start < endA && start < endB && before[start].id === after[start].id) start++;
  while (endA > start && endB > start && before[endA - 1].id === after[endB - 1].id) { endA--; endB--; }

  const pairs = Array.from({ length: start }, (_, i): [number, number] => [i, i]);
  const rows = endA - start;
  const cols = endB - start;
  if (rows && cols && rows * cols <= MAX_ALIGNMENT_CELLS) {
    const width = cols + 1;
    const lengths = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i--) for (let j = cols - 1; j >= 0; j--) {
      lengths[i * width + j] = before[start + i].id === after[start + j].id
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
    for (let i = 0, j = 0; i < rows && j < cols;) {
      if (before[start + i].id === after[start + j].id) pairs.push([start + i++, start + j++]);
      else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) i++;
      else j++;
    }
  }
  for (let i = endA, j = endB; i < before.length; i++, j++) pairs.push([i, j]);
  return pairs;
}

function sameItems(before: Node[], after: Node[]) {
  if (before.length !== after.length) return false;
  const sorted = (items: Node[]) => items.map(item => item.id).sort((a, b) => a - b);
  const right = sorted(after);
  return sorted(before).every((id, i) => id === right[i]);
}

export function compareJson(before: string, after: string): JsonComparison {
  const ids = new Map<string, number>();
  const intern = (signature: string) => {
    let id = ids.get(signature);
    if (id === undefined) ids.set(signature, id = ids.size);
    return id;
  };
  const left = readJson(before, intern);
  const right = readJson(after, intern);
  const changes: JsonChange[] = [];
  let truncated = false;
  let pathBudget = 1_000_000;

  function describe(source: string, node: Node) {
    if (node.entries) return node.entries.size ? `{ ${node.entries.size} ${node.entries.size === 1 ? 'key' : 'keys'} }` : '{}';
    if (node.items) return node.items.length ? `[ ${node.items.length} ${node.items.length === 1 ? 'item' : 'items'} ]` : '[]';
    const text = source.slice(node.from, Math.min(node.to, node.from + 201));
    return text.length > 200 ? text.slice(0, 200) + '…' : text;
  }

  // A property is highlighted from its key; anything else from the value itself.
  function record(kind: JsonChange['kind'], path: string, a?: Entry, b?: Entry) {
    pathBudget -= path.length;
    if (changes.length >= MAX_CHANGES || (pathBudget < 0 && changes.length)) { truncated = true; return; }
    const side = (source: string, entry?: Entry) => entry && {
      from: entry.from, to: kind === 'reordered' ? entry.node.from + 1 : entry.node.to, text: describe(source, entry.node),
    };
    changes.push({ kind, path: path || 'Whole document', before: side(before, a), after: side(after, b) });
  }

  const item = (node: Node): Entry => ({ from: node.from, node });
  const property = (path: string, key: string) =>
    /^[A-Za-z_$][\w$]*$/.test(key) ? (path ? `${path}.${key}` : key) : `${path}[${JSON.stringify(key)}]`;

  function compare(a: Entry, b: Entry, path: string) {
    if (a.node.id === b.node.id) return;
    if (a.node.entries && b.node.entries) return compareObjects(a.node.entries, b.node.entries, path);
    if (a.node.items && b.node.items) return compareLists(a, b, a.node.items, b.node.items, path);
    record('changed', path, a, b);
  }

  function compareObjects(a: Map<string, Entry>, b: Map<string, Entry>, path: string) {
    for (const [key, entry] of a) {
      const other = b.get(key);
      if (other) compare(entry, other, property(path, key));
      else record('removed', property(path, key), entry);
    }
    for (const [key, entry] of b) if (!a.has(key)) record('added', property(path, key), undefined, entry);
  }

  function compareLists(a: Entry, b: Entry, itemsA: Node[], itemsB: Node[], path: string) {
    if (sameItems(itemsA, itemsB)) return record('reordered', path, a, b);

    const key = identityKey(itemsA, itemsB);
    if (key) {
      const byId = (items: Node[]) => new Map(items.map(node => [node.entries!.get(key)!.node.identity!, node]));
      const mapA = byId(itemsA);
      const mapB = byId(itemsB);
      const label = (id: string) => `${path}[${key}=${id.startsWith('"') ? JSON.parse(id) : readable(id)}]`;
      const readable = (id: string) => {
        const node = (mapA.get(id) ?? mapB.get(id))!.entries!.get(key)!.node;
        return mapA.has(id) ? before.slice(node.from, node.to) : after.slice(node.from, node.to);
      };
      const sharedA = [...mapA.keys()].filter(id => mapB.has(id));
      const sharedB = [...mapB.keys()].filter(id => mapA.has(id));
      if (sharedA.some((id, i) => id !== sharedB[i])) record('reordered', path, a, b);
      for (const [id, node] of mapA) {
        const other = mapB.get(id);
        if (other) compare(item(node), item(other), label(id));
        else record('removed', label(id), item(node));
      }
      for (const [id, node] of mapB) if (!mapA.has(id)) record('added', label(id), undefined, item(node));
      return;
    }

    let i = 0;
    let j = 0;
    for (const [nextA, nextB] of [...alignEqual(itemsA, itemsB), [itemsA.length, itemsB.length]]) {
      while (i < nextA && j < nextB) { compare(item(itemsA[i]), item(itemsB[j]), `${path}[${j}]`); i++; j++; }
      for (; i < nextA; i++) record('removed', `${path}[${i}]`, item(itemsA[i]));
      for (; j < nextB; j++) record('added', `${path}[${j}]`, undefined, item(itemsB[j]));
      i = nextA + 1;
      j = nextB + 1;
    }
  }

  compare(item(left.root), item(right.root), '');
  return { changes, truncated, duplicateKeys: left.duplicateKeys || right.duplicateKeys };
}
