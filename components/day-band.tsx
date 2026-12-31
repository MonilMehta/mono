'use client';

import { useEffect, useRef, useState } from 'react';

const CELL = 6;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A still picture that belongs to one day. The sun sits where the day has got to. */
export function DayBand({ now }: { now: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [{ width, rows }, setSize] = useState({ width: 0, rows: 0 });
  const date = new Date(now), seed = date.getFullYear() * 400 + date.getMonth() * 32 + date.getDate(), part = Math.floor((date.getHours() * 60 + date.getMinutes()) / 10) / 144;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.ceil(entry.contentRect.width / CELL), rows: Math.floor(entry.contentRect.height / CELL) }));
    observer.observe(canvas.current!.parentElement!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = canvas.current, brush = element?.getContext('2d');
    if (!element || !brush || !width || !rows) return;
    const density = Math.min(2, devicePixelRatio || 1);
    element.width = width * CELL * density; element.height = rows * CELL * density;
    element.style.width = `${width * CELL}px`;
    brush.scale(density, density);
    const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v); };
    const smooth = (x: number, y: number) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
    };
    const sunX = Math.round(6 + part * (width - 12)), sunY = Math.round(rows * (.72 - Math.sin(part * Math.PI) * .42));
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
      const slant = x + y * 2.6;
      // Long strokes, laid down at an angle, that run dry toward the bottom.
      const stroke = smooth(slant * .022, y * .1 + x * .008) * .7 + smooth(slant * .07, y * .45) * .24 + smooth(x * .4, y * .8) * .06;
      const dither = (BAYER[(y % 4) * 4 + x % 4] + .5) / 16 - .5;
      const depth = stroke + .2 - (y / rows) ** 1.25 * .78 + dither * .13;
      const reach = Math.hypot(x - sunX, y - sunY) + dither * .25;
      const ink = reach < 4.6 ? 'sun' : reach < 6.2 ? 'yellow' : depth > .6 ? 'yellow' : depth > .47 ? 'orange' : depth > .41 ? 'red' : depth > .29 ? 'blue' : depth > .23 ? 'black' : null;
      if (!ink) continue;
      brush.fillStyle = { sun: '#f2543d', yellow: '#ffd83d', orange: '#ff9b3f', red: '#f2543d', blue: '#3d5bf2', black: '#17171a' }[ink];
      brush.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
    }
  }, [width, rows, seed, part]);
  return <div className="day-band" aria-hidden="true"><canvas ref={canvas} /></div>;
}
