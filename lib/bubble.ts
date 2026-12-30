const SNAP = .55;
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

// Outline of one window (progress 0) dividing into two halves (progress 1).
export function bubblePath(width: number, height: number, progress: number, vertical: boolean, middle: number, gap: number, radius: number) {
  const center = height / 2;
  const pull = Math.min(1, progress / SNAP);
  const release = Math.max(0, (progress - SNAP) / (1 - SNAP));
  // The neck closes towards the center, then its two tips spring back and settle.
  const neck = center * (1 - smooth(pull));
  const settle = release === 1 ? 1 : 1 - Math.exp(-3.5 * release) * Math.cos(5 * release);
  const reach = Math.min(center, 150);
  const belly = 26 * smooth(pull);
  const corner = Math.min(center, radius * pull + 34 * Math.sin(Math.PI * progress));

  // Distance from the seam to the inner edge, at a distance from the center line.
  function inset(distance: number) {
    const pinch = belly * smooth((distance - neck) / reach);
    const flat = pinch + (gap / 2 - pinch) * settle;
    const rest = center - distance;
    const curve = rest < corner ? corner - Math.sqrt(corner * corner - (corner - rest) ** 2) : 0;
    return (release ? flat : pinch) + curve;
  }

  const format = (n: number) => progress === 1 ? n : n.toFixed(1);
  const place = (x: number, y: number) => vertical ? `${format(y)} ${format(x)}` : `${format(x)} ${format(y)}`;
  const steps = 72, bend = 8;
  // Cosine spacing samples the rounded ends more closely than the straight middle.
  const seam = Array.from({ length: steps + 1 }, (_, i) => {
    const y = center * (1 - Math.cos(Math.PI * i / steps));
    return { y, gap: inset(Math.abs(y - center)) };
  });
  const ends = Array.from({ length: bend + 1 }, (_, i) => {
    const angle = Math.PI / 2 * i / bend;
    return [radius * (1 - Math.sin(angle)), radius * (1 - Math.cos(angle))];
  });

  // Joined edges overlap slightly in the surface and are left out of the outline.
  const joined = (gap: number) => gap < .3;
  const outer = [...ends.map(([x, y]) => [x, height - y]), ...[...ends].reverse()];
  const halves = [1, -1].map(side => {
    const edge = (gap: number, y: number) => place(middle - side * gap, y);
    const rim = outer.map(([x, y]) => place(side > 0 ? x : width - x, y));
    const boundary = seam.map(({ y, gap }) => edge(joined(gap) ? -.5 : gap, y));
    const points = [...rim, ...boundary];
    const surface = `M${(side > 0 ? points : points.reverse()).join(' L')}Z`;
    let pen = 'L';
    const inner = seam.map(({ y, gap }) => {
      const command = joined(gap) ? 'M' : pen;
      pen = joined(gap) ? 'M' : 'L';
      return `${command}${edge(gap, y)}`;
    });
    const outline = `M${rim.join(' L')} L${edge(seam[0].gap, 0)} ${inner.join(' ')} M${edge(seam[steps].gap, height)} L${rim[0]}`;
    return { surface, outline };
  });
  return { surface: halves[0].surface + halves[1].surface, outline: halves[0].outline + halves[1].outline };
}
