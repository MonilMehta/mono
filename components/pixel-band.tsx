'use client';

import { useEffect, useState, type RefObject } from 'react';

export const CELL = 6;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** An even scatter from -0.5 to 0.5, so colours blend without randomness. */
export const dither = (x: number, y: number) => (BAYER[(y % 4) * 4 + x % 4] + .5) / 16 - .5;

/** Smooth noise that is always the same for one seed. */
export function noise(seed: number) {
  const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v); };
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
  };
}

/** Mixes two hex colours. Not every canvas understands CSS colour functions. */
export function mix(from: string, to: string, share: number) {
  const parts = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const a = parts(from), b = parts(to);
  return `rgb(${a.map((value, i) => Math.round(value + (b[i] - value) * share)).join(' ')})`;
}

type Paint = (cell: (x: number, y: number, colour: string, solid?: boolean) => void, columns: number, rows: number) => void;

/** Fits a canvas of square pixels to its parent and repaints when the size or `key` changes. */
export function usePixels(canvas: RefObject<HTMLCanvasElement | null>, paint: Paint, key: unknown) {
  const [{ columns, rows }, setSize] = useState({ columns: 0, rows: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ columns: Math.ceil(entry.contentRect.width / CELL), rows: Math.floor(entry.contentRect.height / CELL) }));
    observer.observe(canvas.current!.parentElement!);
    return () => observer.disconnect();
  }, [canvas]);
  useEffect(() => {
    const element = canvas.current, brush = element?.getContext('2d');
    if (!element || !brush || !columns || !rows) return;
    const density = Math.min(2, devicePixelRatio || 1);
    element.width = columns * CELL * density; element.height = rows * CELL * density;
    element.style.width = `${columns * CELL}px`;
    brush.scale(density, density);
    paint((x, y, colour, solid) => { brush.fillStyle = colour; brush.fillRect(x * CELL, y * CELL, CELL - Number(!solid), CELL - Number(!solid)); }, columns, rows);
  // The painter is remade on every render. Its key says when the picture itself changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, columns, rows, key]);
}
