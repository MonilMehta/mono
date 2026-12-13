export function extractColors(img: HTMLImageElement): string[] {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  const sampleSize = 50;
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  // Sample real source pixels. Interpolation creates new colors along edges.
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, sampleSize, sampleSize);

  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
  const groups = new Map<string, { hex: string; count: number }>();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    // Group nearby shades for ranking without rounding the copied color.
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = [r, g, b].map(channel => Math.floor(channel / 24)).join();
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { hex: rgbToHex(r, g, b), count: 1 });
  }

  const sorted = [...groups.values()].sort((a, b) => b.count - a.count);
  const result: string[] = [];

  for (const { hex } of sorted) {
    if (result.length >= 6) break;
    if (result.every(other => colorDistance(hex, other) >= 40)) result.push(hex);
  }

  for (const { hex } of sorted) {
    if (result.length >= 6) break;
    if (!result.includes(hex)) result.push(hex);
  }
  return result;
}

function rgbToHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function hexToRgb(hex: string) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? { r: parseInt(result[1], 16), g: parseInt(result[2], 16), b: parseInt(result[3], 16) } : null;
}

export function hexToHsl(hex: string) {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  let { r, g, b } = rgb;
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

function colorDistance(hex1: string, hex2: string) {
  const c1 = hexToRgb(hex1);
  const c2 = hexToRgb(hex2);
  if (!c1 || !c2) return 0;
  return Math.sqrt(Math.pow(c1.r - c2.r, 2) + Math.pow(c1.g - c2.g, 2) + Math.pow(c1.b - c2.b, 2));
}
