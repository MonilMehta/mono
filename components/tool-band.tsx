'use client';

import { useEffect, useRef, useState } from 'react';
import type { ToolDef } from '@/lib/tools-registry';
import { CELL, dither, mix, noise, usePixels } from './pixel-band';

const ICON = 24;
/** Rows below the header where the colour breaks up. */
const EDGE = 10;
// Squares to leave free on the right for each page's own buttons.
const BUTTONS: Partial<Record<ToolDef['id'], number>> = { json: 82, markdown: 52, curl: 46 };

/** The colour behind a tool's title. Its icon is redrawn in big pixels, and the lower edge breaks up into the page. The colour stays plain behind words and buttons. */
export function ToolBand({ tool, isDark }: { tool: ToolDef; isDark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), icon = useRef<HTMLSpanElement>(null);
  const [glyph, setGlyph] = useState<{ id: string; dots: boolean[] }>();
  const Icon = tool.icon;

  // Buttons wrap in a narrow window, so the colour reaches as far down as the header does.
  useEffect(() => {
    const band = canvas.current!.parentElement!, page = band.parentElement!;
    const observer = new ResizeObserver(() => {
      const header = [...page.querySelectorAll<HTMLElement>('.workspace-masthead, [data-tool-header]')].find(node => node.offsetParent);
      if (header) band.style.height = `${header.getBoundingClientRect().bottom - page.getBoundingClientRect().top + EDGE * CELL}px`;
    });
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svg = icon.current?.querySelector('svg');
    if (!svg) return;
    let current = true;
    const image = new Image();
    image.onload = () => {
      const brush = Object.assign(document.createElement('canvas'), { width: ICON, height: ICON }).getContext('2d', { willReadFrequently: true });
      if (!current || !brush) return;
      brush.drawImage(image, 0, 0, ICON, ICON);
      const { data } = brush.getImageData(0, 0, ICON, ICON);
      setGlyph({ id: tool.id, dots: Array.from({ length: ICON * ICON }, (_, i) => data[i * 4 + 3] > 105) });
    };
    image.src = `data:image/svg+xml,${encodeURIComponent(svg.outerHTML.replaceAll('currentColor', '#000'))}`;
    return () => { current = false; };
  }, [tool.id]);

  usePixels(canvas, (cell, columns, rows) => {
    const style = getComputedStyle(canvas.current!), group = style.getPropertyValue('--group').trim(), ink = style.getPropertyValue('--on-block').trim();
    const seed = [...tool.id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 997, smooth = noise(seed);
    const light = mix(group, '#ffffff', .36), deep = mix(group, '#1a1a40', .13);
    // Buttons keep the right-hand side to themselves.
    const left = columns - ICON - Math.max(8, Math.round(columns * .05)) - (BUTTONS[tool.id] ?? 32), top = Math.max(1, Math.round((rows - EDGE - ICON) / 2)), roomy = left > 14 + tool.label.length * 6;
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const scatter = dither(x, y), grain = smooth(x * .05 + y * .12, y * .16) * .75 + smooth(x * .2, y * .5) * .25;
      // The edge wanders, then thins out.
      const edge = rows - 2 - smooth(x * .035, 3) * 4;
      if (y > edge + scatter * 6) continue;
      const near = roomy ? 1 - Math.hypot((x - left - ICON / 2) / (BUTTONS[tool.id] ? 26 : 40), (y - top - ICON / 2) / 24) : -1;
      const tone = grain + near * .55 + scatter * .2;
      const dot = roomy && x >= left && x < left + ICON && y >= top && y < top + ICON && glyph?.id === tool.id && glyph.dots[(y - top) * ICON + x - left];
      const colour = dot ? ink : near > 0 && tone > .92 ? light : near > -.1 && tone > .66 ? deep : group;
      // Fill in behind the pattern, so the page never shows through it.
      if (y < edge - 3) cell(x, y, group, true);
      if (colour !== group || y >= edge - 3) cell(x, y, colour);
    }
  }, `${tool.id} ${glyph?.id} ${isDark}`);

  return <div className="tool-band" aria-hidden="true"><canvas ref={canvas} /><span ref={icon} hidden><Icon key={tool.id} size={ICON} strokeWidth={2} /></span></div>;
}
