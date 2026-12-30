'use client';

import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from './motion';

export function openFromTop(node: Element | null, delay = 0) {
  if (visible(node)) return play(node, { clipPath: ['inset(0 0 100%)', 'inset(0)'] }, { duration: 260 - delay, delay });
}

export function SplitFlap({ value, mode }: { value: string; mode: 'status' | 'endpoint' | 'stamp' }) {
  const root = useRef<HTMLSpanElement>(null);
  const previous = useRef(mode === 'status' ? value : '');
  useLayoutEffect(() => {
    const before = previous.current;
    if (mode === 'status') previous.current = value;
    if (!root.current || still()) return;
    const animations = Array.from(root.current.children, (letter, i) => {
      if (before[i] === value[i] || !visible(letter)) return;
      if (mode === 'stamp') return play(letter, { scale: [1.2, 1], opacity: [0, 1] }, { duration: 135, delay: i * 45 });
      return play(letter, { transform: ['perspective(60px) rotateX(-90deg)', 'none'], opacity: [0, 1] },
        mode === 'status' ? { duration: 260 } : { duration: 220, delay: i * 25 });
    });
    return () => animations.forEach(animation => animation?.cancel());
  }, [value, mode]);

  // At most ten characters (445 ms for an endpoint, 450 ms for a transfer).
  if (value.length > (mode === 'stamp' ? 8 : 10)) return value;
  return <span ref={root}>{Array.from(value, (letter, i) => <span key={i} className="inline-block">{letter}</span>)}</span>;
}
