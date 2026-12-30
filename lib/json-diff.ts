import { Text } from '@codemirror/state';
import { jsonLanguage } from '@codemirror/lang-json';
import { diffArrays } from 'diff';

// Sort properties for comparison only. Each token keeps its original editor line.
function ordered(source: string) {
  if (source.length > 100_000) return;
  try {
    JSON.parse(source);
    const root = jsonLanguage.parser.parse(source).topNode;
    const tokens: string[] = [];
    const lines: number[] = [];
    const doc = Text.of(source.split('\n'));
    function visit(node: typeof root) {
      if (node.type.isError) throw Error();
      if (!node.firstChild) {
        if (node.name !== ',') {
          tokens.push(source.slice(node.from, node.to));
          lines.push(doc.lineAt(node.from).number);
        }
        return;
      }
      if (node.name === 'Object') {
        visit(node.firstChild);
        const keys = node.getChildren('Property').map(child => ({
          child, key: JSON.parse(source.slice(child.from, child.firstChild!.to)) as string,
        }));
        keys.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
        for (const { child } of keys) visit(child);
        visit(node.lastChild!);
      } else {
        for (let child: typeof root | null = node.firstChild; child; child = child.nextSibling) visit(child);
      }
    }
    visit(root);
    return { tokens, lines };
  } catch { return; }
}

export function jsonDiff(left: string, right: string, ignoreOrder: boolean) {
  if (Math.max(left.length, right.length) > 1_000_000) return;
  const a = ignoreOrder && ordered(left);
  const b = a && ordered(right);
  const chunks = diffArrays(b ? a.tokens : left ? left.split('\n') : [], b ? b.tokens : right ? right.split('\n') : [],
    { timeout: 80, maxEditLength: 4000 });
  if (!chunks) return;
  const removed = new Set<number>(), added = new Set<number>();
  const stops: [number, number][] = [];
  let i = 0, j = 0, changing = false;
  let count = 0, before = 0, after = 0;
  for (const chunk of chunks) {
    const size = chunk.value.length;
    if (!chunk.added && !chunk.removed) {
      i += size;
      j += size;
      count += Math.max(before, after);
      before = after = 0;
      changing = false;
      continue;
    }
    const x = b ? a.lines[i] : i + 1;
    const y = b ? b.lines[j] : j + 1;
    if (!changing && (!removed.has(x) || !added.has(y))) stops.push([x, y]);
    changing = true;
    if (chunk.removed) {
      for (let end = i + size; i < end; i++) removed.add(b ? a.lines[i] : i + 1);
      before += size;
    } else {
      for (let end = j + size; j < end; j++) added.add(b ? b.lines[j] : j + 1);
      after += size;
    }
  }
  const changed = b ? Math.max(removed.size, added.size) : count + Math.max(before, after);
  return { changed, removed: [...removed].sort((x,y) => x-y), added: [...added].sort((x,y) => x-y), stops, ordered: !!b };
}
