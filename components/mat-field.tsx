'use client';

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { dayKey, SQUARE, type Rect } from '@/lib/desk';
import { pixels } from '@/lib/pixel-font';

export type Glow = 'color' | 'soft' | 'off';
export type MatFieldHandle = {
  /** A ring of squares spreading from a point on the mat. */
  wave: (x: number, y: number, strength?: number) => void;
  /** Swaps the clock for a word for a moment. */
  spell: (word: string) => void;
  /** Lights the squares under a card in the hand and measures it on the ruler. */
  hold: (card: Rect | null) => void;
  pointer: () => { x: number; y: number } | null;
};
type Props = {
  ref: Ref<MatFieldHandle>;
  width: number;
  height: number;
  compact: boolean;
  glow: Glow;
  days: ReadonlyMap<string, number>;
  onDay: (day: { date: Date; count: number } | null) => void;
};

// Square edges line up with the grid drawn by .cutting-mat.
const X = -17, Y = -15;
const LOOKS = {
  color: { reach: 2.5, gain: 1.25, floor: .8, fall: 620 },
  soft: { reach: 3.6, gain: .6, floor: .35, fall: 300 },
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)');
const scatter = (n: number) => { const value = Math.sin(n * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
const clockText = (now: Date) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

/** Weeks of history that fit beside the clock. */
export function weeksShown(width: number, compact: boolean) {
  const dot = compact ? SQUARE / 2 : SQUARE;
  const weeks = Math.floor((width - 28 - X) / dot) - 1 - (44 / dot + 19);
  return weeks >= 6 ? Math.min(53, weeks) : 0;
}

export function MatField({ ref, width, height, compact, glow, days, onDay }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof start>>(undefined);
  const report = useRef(onDay);
  useEffect(() => { report.current = onDay; });

  useEffect(() => {
    const field = start(canvas.current!, mark.current!, day => report.current(day));
    engine.current = field;
    return () => { engine.current = undefined; field.stop(); };
  }, []);
  useEffect(() => { engine.current?.fit(width, height, compact); }, [width, height, compact]);
  useEffect(() => { engine.current?.tune(glow); }, [glow]);
  useEffect(() => { engine.current?.show(days); }, [days]);

  useImperativeHandle(ref, () => ({
    wave: (x, y, strength) => engine.current?.wave(x, y, strength),
    spell: word => engine.current?.spell(word),
    hold: card => engine.current?.hold(card),
    pointer: () => engine.current?.pointer() ?? null,
  }), []);

  return <>
    <canvas ref={canvas} className="mat-field" aria-hidden="true" />
    <div ref={mark} className="mat-mark" aria-hidden="true"><b /></div>
  </>;
}

function start(canvas: HTMLCanvasElement, mark: HTMLDivElement, onDay: Props['onDay']) {
  const mat = canvas.parentElement!, scroller = mat.parentElement!, brush = canvas.getContext('2d')!, still = calm();
  let width = 0, height = 0, dot = SQUARE, columns = 0, rows = 0;
  let touch = new Float32Array(), lit = new Float32Array(), want = new Float32Array(), shade = new Float32Array(), noise = new Float32Array();
  let glow: Glow = 'color', days: ReadonlyMap<string, number> = new Map();
  let point: { x: number; y: number } | null = null, hand: Rect | null = null;
  let waves: { x: number; y: number; time: number; strength: number }[] = [];
  let word = '', wordTimer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0, last = 0;
  // Only the part of the mat near the screen is drawn. A long mat would need a canvas too large to paint.
  let top = 0, span = 0;
  const squares = new Map<number, Date>();

  function wake() {
    if (frame || !columns) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    const elapsed = Math.min(48, now - last), look = glow === 'off' ? null : LOOKS[glow], quiet = still.matches;
    last = now;
    waves = waves.filter(item => now - item.time < 1200);
    brush.clearRect(0, top, width, span);
    let busy = waves.length > 0;
    const firstRow = Math.max(0, Math.floor((top - Y) / dot)), lastRow = Math.min(rows, Math.ceil((top + span - Y) / dot));
    for (let row = firstRow, i = firstRow * columns; row < lastRow; row++) for (let column = 0; column < columns; column++, i++) {
      const x = X + column * dot, y = Y + row * dot, middleX = x + dot / 2, middleY = y + dot / 2;
      let aim = 0;
      if (look && !quiet) {
        if (point && !hand) {
          const distance = Math.hypot(middleX - point.x, middleY - point.y) / SQUARE;
          if (distance < look.reach) aim = (1 - distance / look.reach) ** 1.3 * look.gain * (look.floor + noise[i] * (1 - look.floor));
        }
        for (const item of waves) {
          const age = now - item.time, edge = Math.abs(Math.hypot(middleX - item.x, middleY - item.y) / SQUARE - age / 48);
          if (edge < 1.7) aim = Math.max(aim, (1 - edge / 1.7) * item.strength * (1 - age / 1200) * (.4 + noise[i] * .6));
        }
      }
      // A card in the hand casts a plain shadow. Colour is only for the pointer.
      const under = hand && middleX > hand.left - SQUARE && middleX < hand.left + hand.width + SQUARE && middleY > hand.top - SQUARE && middleY < hand.top + hand.height + SQUARE ? .2 : 0;
      if (shade[i] !== under) {
        const gap = under - shade[i];
        shade[i] = quiet || Math.abs(gap) < .008 ? under : shade[i] + gap * (1 - Math.exp(-elapsed / (gap > 0 ? 40 : 110)));
        busy = true;
      }
      const before = touch[i];
      touch[i] = quiet ? aim : before + (aim - before) * (1 - Math.exp(-elapsed / (aim > before ? 45 : (look?.fall ?? 200) * (.6 + noise[i] * .8))));
      if (touch[i] < .004) touch[i] = 0;
      if (Math.abs(touch[i] - before) > .0005) busy = true;
      if (lit[i] !== want[i]) {
        const gap = want[i] - lit[i];
        lit[i] = quiet || Math.abs(gap) < .008 ? want[i] : lit[i] + gap * (1 - Math.exp(-elapsed / (55 + noise[i] * 110)));
        busy = true;
      }
      if (shade[i]) { brush.fillStyle = `rgba(220,234,209,${shade[i]})`; brush.fillRect(x + 1, y + 1, dot - 1, dot - 1); }
      if (lit[i]) { brush.fillStyle = `rgba(220,234,209,${lit[i]})`; brush.fillRect(x + 1, y + 1, dot - 1, dot - 1); }
      const heat = touch[i];
      if (!heat) continue;
      if (glow === 'color') {
        brush.globalAlpha = Math.min(1, heat * 2.6);
        brush.fillStyle = heat > .78 ? '#ef8f5f' : heat > .5 ? '#f2c477' : heat > .26 ? '#f3e5a8' : heat > .12 ? '#8fb3dc' : '#5f8f78';
      } else { brush.globalAlpha = heat * .4; brush.fillStyle = '#dcebcf'; }
      brush.fillRect(x + 1, y + 1, dot - 1, dot - 1);
      brush.globalAlpha = 1;
    }
    frame = busy ? requestAnimationFrame(draw) : 0;
  }

  // The clock or a word on the left. One square a day on the right, newest last, Monday on top.
  function display(instant = false) {
    if (!columns) return;
    want.fill(0);
    squares.clear();
    const now = new Date(), left = 44 / dot, top = 110 / dot;
    for (const [column, row] of pixels(word || clockText(now)).cells) {
      if (!word && column === 8 && now.getSeconds() % 2 && !still.matches) continue;
      if (left + column < columns - 1) want[(top + row) * columns + left + column] = .82;
    }
    const weeks = weeksShown(width, dot < SQUARE), end = Math.floor((width - 28 - X) / dot) - 1, today = (now.getDay() + 6) % 7;
    for (let week = 0; week < weeks; week++) for (let row = 0; row < 7; row++) {
      const back = week * 7 + today - row;
      if (back < 0) continue;
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back), count = days.get(dayKey(date)) ?? 0;
      const i = (top - 1 + row) * columns + end - week;
      want[i] = count ? .15 + Math.min(count, 8) * .07 : .05;
      squares.set(i, date);
    }
    if (instant) lit.set(want);
    wake();
  }

  /** Keeps the drawn part around what is on screen, in whole squares. */
  function follow(force = false) {
    if (!columns) return;
    const seen = scroller.scrollTop, view = scroller.clientHeight, need = Math.min(height, Math.ceil(view * 2 / SQUARE) * SQUARE);
    if (!force && span === need && seen >= top && Math.min(height, seen + view) <= top + span) return;
    const from = Math.floor(top / dot) * columns, to = Math.ceil((top + span) / dot + 2) * columns;
    top = Math.max(0, Math.min(Math.ceil((height - need) / SQUARE) * SQUARE, Math.round((seen - (need - view) / 2) / SQUARE) * SQUARE));
    if (force || span !== need) {
      span = need;
      const density = Math.min(2, devicePixelRatio || 1);
      canvas.width = width * density; canvas.height = span * density;
      canvas.style.width = `${width}px`; canvas.style.height = `${span}px`;
    }
    canvas.style.top = `${top}px`;
    const density = canvas.width / width;
    brush.setTransform(density, 0, 0, density, 0, -top * density);
    touch.fill(0, from, to); shade.fill(0, from, to); lit.set(want);
    // Moving a canvas shows its old picture, so redraw before the next paint.
    cancelAnimationFrame(frame);
    draw(last = performance.now());
  }
  const onScroll = () => follow();

  function measure(x: number, span = 0) {
    mark.dataset.on = 'true';
    mark.style.transform = `translateX(${x}px)`;
    mark.style.width = `${span || 1}px`;
    mark.firstElementChild!.textContent = span ? `${Math.round(span / SQUARE)} wide` : ((x - 28) / SQUARE).toFixed(1);
  }

  function onMove(event: PointerEvent) {
    const box = mat.getBoundingClientRect();
    point = { x: event.clientX - box.left - mat.clientLeft, y: event.clientY - box.top - mat.clientTop };
    wake();
    if (hand) return;
    measure(Math.max(28, Math.min(width - 28, point.x)));
    const date = squares.get(Math.floor((point.y - Y) / dot) * columns + Math.floor((point.x - X) / dot));
    onDay(date ? { date, count: days.get(dayKey(date)) ?? 0 } : null);
  }
  function onLeave() {
    point = null;
    if (!hand) delete mark.dataset.on;
    onDay(null);
    wake();
  }
  const tick = setInterval(() => { if (!document.hidden) display(); }, 1000);
  const onMotion = () => { waves = []; display(true); };
  mat.addEventListener('pointermove', onMove);
  mat.addEventListener('pointerleave', onLeave);
  still.addEventListener('change', onMotion);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  const resized = new ResizeObserver(onScroll);
  resized.observe(scroller);

  return {
    fit(nextWidth: number, nextHeight: number, compact: boolean) {
      if (!nextWidth || !nextHeight) return;
      width = nextWidth; height = nextHeight; dot = compact ? SQUARE / 2 : SQUARE;
      columns = Math.ceil((width - X) / dot); rows = Math.ceil((height - Y) / dot);
      const size = columns * rows;
      touch = new Float32Array(size); lit = new Float32Array(size); want = new Float32Array(size); shade = new Float32Array(size);
      noise = Float32Array.from({ length: size }, (_, i) => scatter(i + 1));
      display(true);
      follow(true);
    },
    tune(next: Glow) { glow = next; waves = []; wake(); },
    show(next: ReadonlyMap<string, number>) { days = next; display(); },
    wave(x: number, y: number, strength = .9) {
      if (still.matches || glow === 'off') return;
      waves.push({ x, y, time: performance.now(), strength: glow === 'soft' ? strength * .7 : strength });
      wake();
    },
    spell(next: string) {
      word = next; display();
      clearTimeout(wordTimer);
      wordTimer = setTimeout(() => { word = ''; display(); }, 1900);
    },
    hold(card: Rect | null) {
      hand = card;
      if (card) measure(Math.max(28, Math.min(width - 28 - card.width, card.left)), card.width);
      else delete mark.dataset.on;
      wake();
    },
    pointer: () => point,
    stop() {
      cancelAnimationFrame(frame); clearInterval(tick); clearTimeout(wordTimer);
      mat.removeEventListener('pointermove', onMove);
      mat.removeEventListener('pointerleave', onLeave);
      still.removeEventListener('change', onMotion);
      scroller.removeEventListener('scroll', onScroll);
      resized.disconnect();
    },
  };
}
