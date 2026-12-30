export function bulkChange(before: string, after: string) {
  const a = Array.from(before), b = Array.from(after);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let x = a.length, y = b.length;
  while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
  return Math.max(x, y) - i > 1;
}

// One alpha sample per module. A different grid starts from blank paper.
export function printOrder(next: Uint8ClampedArray, previous?: Uint8ClampedArray) {
  const n = Math.sqrt(next.length / 4);
  const rings: number[][] = [];
  for (let i = 0; i < n * n; i++) {
    const alpha = i * 4 + 3;
    if (next[alpha] === (previous?.length === next.length ? previous[alpha] : 0)) continue;
    const radius = Math.floor(Math.hypot(i % n, Math.floor(i / n)));
    (rings[radius] ??= []).push(i);
  }
  return rings.filter(Boolean);
}
