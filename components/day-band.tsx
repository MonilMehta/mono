'use client';

import { useRef } from 'react';
import { dither, noise, usePixels } from './pixel-band';
import { useTheme } from './theme-provider';

const DAY = ['#ffd83d', '#ff9b3f', '#f2543d', '#3d5bf2', '#17171a'];

/** A still picture that belongs to one day. On the Desk, the sun sits where the day has got to. Other pages name theme colours to paint with. */
export function DayBand({ now, inks = DAY, sun = true }: { now: number; inks?: string[]; sun?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { isDark } = useTheme();
  const date = new Date(now), seed = date.getFullYear() * 400 + date.getMonth() * 32 + date.getDate(), part = Math.floor((date.getHours() * 60 + date.getMinutes()) / 10) / 144;
  usePixels(canvas, (cell, columns, rows) => {
    const smooth = noise(seed), style = getComputedStyle(canvas.current!);
    const colours = inks.map(ink => ink.startsWith('--') ? style.getPropertyValue(ink).trim() : ink);
    const sunX = Math.round(6 + part * (columns - 12)), sunY = Math.round(rows * (.72 - Math.sin(part * Math.PI) * .42));
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const slant = x + y * 2.6, scatter = dither(x, y);
      // Long strokes, laid down at an angle, that run dry toward the bottom.
      const stroke = smooth(slant * .022, y * .1 + x * .008) * .7 + smooth(slant * .07, y * .45) * .24 + smooth(x * .4, y * .8) * .06;
      const depth = stroke + .2 - (y / rows) ** 1.25 * .78 + scatter * .13;
      const reach = sun ? Math.hypot(x - sunX, y - sunY) + scatter * .25 : Infinity;
      const ink = reach < 4.6 ? DAY[2] : reach < 6.2 ? DAY[0] : [.6, .47, .41, .29, .23].findIndex(edge => depth > edge);
      if (ink !== -1) cell(x, y, typeof ink === 'string' ? ink : colours[ink]);
    }
  }, `${seed} ${sun && part} ${inks} ${isDark}`);
  return <div className="day-band" aria-hidden="true"><canvas ref={canvas} /></div>;
}
