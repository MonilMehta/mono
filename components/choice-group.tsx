'use client';

import { useLayoutEffect, useRef } from 'react';

type Props = { className: string; 'aria-label': string; children: React.ReactNode };

function bounds(node: HTMLElement, element: HTMLElement) {
  const origin = node.getBoundingClientRect();
  const { left, top, width, height } = element.getBoundingClientRect();
  return {
    left: left - origin.left + node.scrollLeft - node.clientLeft + 'px',
    top: top - origin.top + node.scrollTop - node.clientTop + 'px',
    width: width + 'px', height: height + 'px',
  };
}

export function ChoiceGroup(props: Props) {
  const group = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLButtonElement | null>(null);
  const thumb = useRef<HTMLElement>(null);
  const selected = () => group.current!.querySelector<HTMLButtonElement>(':scope > button[aria-pressed=true]');

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = null;
    if (!last?.offsetWidth || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const active = selected();
    if (!active?.offsetWidth || active === last) return;

    const node = group.current!;
    const indicator = thumb.current!;
    const from = bounds(node, indicator.hidden ? last : indicator);
    indicator.getAnimations().forEach(animation => animation.cancel());
    indicator.hidden = true;

    // Borrow the real active paint, including chip borders, rings and underlines.
    const style = getComputedStyle(active);
    Object.assign(indicator.style, {
      backgroundColor: style.backgroundColor, borderRadius: style.borderRadius, boxShadow: style.boxShadow,
      borderTop: style.borderTop, borderRight: style.borderRight, borderBottom: style.borderBottom, borderLeft: style.borderLeft,
    });
    const to = bounds(node, active);
    indicator.hidden = false;
    const motion = indicator.animate([from, to], { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' });
    motion.onfinish = () => { indicator.hidden = true; };
  });

  useLayoutEffect(() => {
    const indicator = thumb.current!;
    const stop = () => {
      indicator.getAnimations().forEach(animation => animation.cancel());
      indicator.hidden = true;
      previous.current = null;
    };
    window.addEventListener('resize', stop);
    return () => {
      window.removeEventListener('resize', stop);
      stop();
    };
  }, []);

  // Preference restores and hidden panels can change selection without a click.
  return <div ref={group} role="group" data-choice="" {...props} onClickCapture={event => {
    const option = (event.target as Element).closest('button[aria-pressed=false]');
    if (option) previous.current = selected();
  }}>
    {props.children}
    <i hidden aria-hidden="true" ref={thumb} />
  </div>;
}
