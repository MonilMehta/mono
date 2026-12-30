import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from '@/components/motion';

export function RollingDigits({ value }: { value: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = value;
    if (value === '0' || !root.current || document.hidden || still() || !visible(root.current)) return;
    const cleanups = Array.from(root.current.querySelectorAll<HTMLElement>('bdi'), digit => {
      const index = Number(digit.dataset.index);
      const before = old[index + old.length - value.length];
      if (!before || before === value[index] || !/\p{Nd}/u.test(before)) return;
      const ghost = document.createElement('span');
      ghost.ariaHidden = 'true';
      ghost.className = 'absolute inset-x-0 bottom-full pointer-events-none select-none';
      ghost.textContent = before;
      digit.append(ghost);
      const roll = play(digit, { transform: ['translateY(100%)', 'none'] }, { duration: 220 });
      if (roll) roll.onfinish = roll.oncancel = () => ghost.remove();
      else ghost.remove();
      return () => { roll?.cancel(); ghost.remove(); };
    });
    return () => cleanups.forEach(clean => clean?.());
  }, [value]);

  return <span ref={root} className="tabular-nums">{value.split('').map((char, i) =>
    /\p{Nd}/u.test(char) ? <span key={value.length - i} className="inline-block overflow-hidden align-bottom">
      <bdi className="relative inline-block align-bottom" data-index={i}>{char}</bdi>
    </span> : char
  )}</span>;
}
