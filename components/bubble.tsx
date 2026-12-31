'use client';

import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { animate } from 'framer-motion';
import { bubblePath } from '@/lib/bubble';

export const PaneTransitions = createContext(false);

export function SplitPanes({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useBubble(true, useContext(PaneTransitions));
  return <div ref={ref} data-panes className={className}>{children}</div>;
}

export function useBubble(split: boolean, enter?: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const progress = useRef(enter ? 0 : Number(split));
  const height = useRef(0);
  const layout = useRef<{ vertical: boolean; gap: number; fraction: number; radius: number }>(null);

  useLayoutEffect(() => {
    const node = ref.current!;
    const [a, b] = Array.from(node.children);
    function measure() {
      const first = a.getBoundingClientRect(), second = b.getBoundingClientRect();
      if (!first.width || !second.width) return;
      const vertical = second.top >= first.bottom;
      const gap = vertical ? second.top - first.bottom : second.left - first.right;
      const fraction = vertical ? first.height / (first.height + second.height) : first.width / (first.width + second.width);
      layout.current = { vertical, gap, fraction, radius: parseFloat(getComputedStyle(a).borderTopLeftRadius) };
    }
    if (split && enter !== false) measure();
    // Only mode switches need the previous size and seam once a pane is hidden.
    if (enter !== undefined) return;
    const observer = new ResizeObserver(() => {
      if (node.hasAttribute('data-dividing') || !node.offsetWidth) return;
      height.current = node.getBoundingClientRect().height;
      if (split) measure();
    });
    observer.observe(node);
    observer.observe(a);
    observer.observe(b);
    return () => observer.disconnect();
  }, [split, enter]);

  useLayoutEffect(() => {
    const node = ref.current!;
    const target = Number(split), start = progress.current;
    const { width, height: to } = node.getBoundingClientRect();
    if (!width || !layout.current || start === target || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      progress.current = target;
      height.current = to;
      return;
    }
    const { vertical, gap, fraction, radius } = layout.current;
    const from = height.current || to;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const line = svg.appendChild(document.createElementNS(ns, 'path'));
    svg.setAttribute('aria-hidden', 'true');
    svg.dataset.bubble = '';
    node.append(svg);
    node.dataset.dividing = '';

    function draw(p: number) {
      progress.current = p;
      const tall = from + (to - from) * (p - start) / (target - start);
      height.current = tall;
      if (from !== to) node.style.height = `${tall}px`;
      const length = vertical ? tall : width;
      const middle = (length - gap) * fraction + gap / 2;
      const shape = bubblePath(length, vertical ? width : tall, p, vertical, middle, gap, radius);
      line.setAttribute('d', shape.outline);
      node.style.clipPath = `path('${shape.surface}')`;
    }
    function clear() {
      if (!svg.parentNode) return;
      window.removeEventListener('resize', resize);
      delete node.dataset.dividing;
      node.style.clipPath = node.style.height = '';
      // Restore card colours before re-enabling their theme transitions.
      void node.offsetHeight;
      svg.remove();
    }
    draw(start);
    const animation = animate(start, target, {
      duration: .5, ease: [.4, 0, .5, 1], onUpdate: draw,
      onComplete: finish,
    });
    function finish() {
      progress.current = target;
      clear();
      height.current = node.getBoundingClientRect().height;
    }
    function resize() { animation.stop(); finish(); }
    window.addEventListener('resize', resize);
    return () => { animation.stop(); clear(); };
  }, [split, enter]);
  return ref;
}
