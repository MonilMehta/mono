// Consume equal lines in source order, including when trimming merges two keys.
export function matchLines(before: string[], after: string[], trim: boolean) {
  const positions = new Map<string, number[]>();
  const key = (line: string) => trim ? line.trim() : line;
  before.forEach((line, index) => {
    const name = key(line);
    if (!positions.has(name)) positions.set(name, []);
    positions.get(name)!.push(index);
  });
  const from = after.map(line => positions.get(key(line))?.shift());
  return { from, removed: [...positions.values()].flat() };
}
