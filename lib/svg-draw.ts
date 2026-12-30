export function canDraw(markup: string, bytes: number, shapes: number) {
  return bytes <= 100_000 && shapes > 0 && shapes <= 60 &&
    !/animation|transition|mask|filter|stroke-dash|@keyframes/i.test(markup);
}

// The detached document is only serialized for an image data URI.
export function outline(markup: string, bytes: number) {
  if (bytes > 100_000) return;
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const root = doc.documentElement;
  const shapes = root.querySelectorAll('path,rect,circle,ellipse,line,polygon,polyline');
  if (!canDraw(markup, bytes, shapes.length) ||
      root.querySelector(':not(g,path,rect,circle,ellipse,line,polygon,polyline,title,desc)')) return;
  const [, , w, h] = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const hairline = String(Math.max(w || parseFloat(root.getAttribute('width') ?? '') || 100, h || parseFloat(root.getAttribute('height') ?? '') || 100) / 160);
  for (const shape of shapes) {
    shape.setAttribute('pathLength', '1');
    // A non-scaling stroke measures its dashes in screen pixels, which breaks the line into pieces.
    shape.removeAttribute('vector-effect');
    const stroke = shape.closest('[stroke]')?.getAttribute('stroke');
    if (!stroke || stroke === 'none') {
      const fill = shape.closest('[fill]')?.getAttribute('fill');
      shape.setAttribute('stroke', fill || 'currentColor');
      shape.setAttribute('stroke-width', hairline);
    }
  }
  const style = doc.createElementNS(root.namespaceURI, 'style');
  style.textContent = `
    path,rect,circle,ellipse,line,polygon,polyline {
      fill:none!important; stroke-dasharray:1.02 1; animation:draw 480ms ease-in-out both;
    }
    @keyframes draw { from { stroke-dashoffset:1.02 } to { stroke-dashoffset:0 } }
  `;
  root.append(style);
  return new XMLSerializer().serializeToString(root);
}

// The final number reserves its own width and remains selectable throughout.
export function countLabel(node: HTMLElement | null, duration: number, label: (progress: number) => string) {
  if (!node) return;
  const box = node.getBoundingClientRect();
  if (!box.width || box.top >= innerHeight || box.bottom <= 0) return;
  const layer = document.createElement('span');
  layer.className = 'absolute inset-x-0 top-0 pointer-events-none select-none';
  layer.setAttribute('aria-hidden', 'true');
  node.after(layer);
  node.style.opacity = '0';
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    node.style.removeProperty('opacity');
    layer.remove();
  };
  const start = performance.now();
  function tick(now: number) {
    const progress = Math.max(0, (now - start) / duration);
    if (progress >= 1) return stop();
    layer.textContent = label(progress);
    frame = requestAnimationFrame(tick);
  }
  tick(start);
  return stop;
}
