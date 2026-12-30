import { useLayoutEffect, useRef } from 'react';
import { play, still, visible } from './motion';

export function pushPin(icon: Element | null, lift = false) {
  if (!visible(icon) || still()) return;
  icon.getAnimations().forEach(animation => { if (animation.id === 'pin') animation.cancel(); });
  return play(icon, { transform: ['translateY(-2px) rotate(-24deg)', 'none'] },
    { id: 'pin', duration: 240, direction: lift ? 'reverse' : 'normal' });
}

// Keep a noninteractive copy in flow for one commit while the real row leaves.
export function useLeavingRow() {
  const pending = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const copies = pending.current;
    pending.current = [];
    return () => copies.forEach(copy => copy.remove());
  });
  return (row: HTMLElement | null, action: 'complete' | 'hide' | 'pin' | 'unpin', retained = false) => {
    if (!visible(row) || still() || (row.textContent?.length ?? 0) > 4096) return;
    const height = row.offsetHeight;
    const copy = row.cloneNode(true) as HTMLElement;
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    copy.style.pointerEvents = 'none';
    copy.style.overflow = 'hidden';
    copy.removeAttribute('data-match');
    copy.removeAttribute('data-shortcut');
    // All matches keeps the original row, including hidden and pinned items.
    if (retained) {
      Object.assign(copy.style, { position: 'absolute', inset: '0', background: 'var(--card)' });
      row.append(copy);
    } else row.before(copy);
    pending.current.push(copy);
    const title = copy.querySelector<HTMLElement>('.task-list-title span');
    if (title) {
      title.style.position = 'relative';
      const line = document.createElement('span');
      line.style.cssText = 'position:absolute;inset:50% 0 auto;height:1px;background:currentColor;transform-origin:left';
      title.append(line);
      play(line, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: 180 });
    }
    if (action === 'unpin') copy.querySelector<HTMLElement>('.sidebar-pin')!.style.opacity = '1';
    if (action === 'pin' || action === 'unpin') {
      const pin = copy.querySelector('.lucide-pin, .lucide-pin-off');
      if (action === 'pin') pin?.setAttribute('fill', 'currentColor');
      pushPin(pin, action === 'unpin');
    }
    const delay = action === 'complete' ? 180 : action === 'pin' ? 200 : 0;
    const close = play(copy, [
      { height: height + 'px', opacity: 1 },
      { height: '0px', paddingBlock: '0px', borderWidth: '0px', opacity: 0 },
    ], { duration: 240, delay });
    if (close) close.onfinish = close.oncancel = () => copy.remove();
    else copy.remove();
  };
}
