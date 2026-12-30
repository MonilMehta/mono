import { useLayoutEffect, useRef, type RefObject } from 'react';

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Animations leave no styles behind, so every screen rests exactly as its own CSS draws it.
export function play(node: Element | null | undefined, frames: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions = {}) {
  if (!node || still()) return;
  return node.animate(frames, { duration: 300, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards', ...options });
}

export function visible(node: Element | null | undefined, pane?: Element | null): node is Element {
  if (!node) return false;
  const box = node.getBoundingClientRect();
  const bounds = pane?.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.bottom > Math.max(0, bounds?.top ?? 0) && box.top < Math.min(innerHeight, bounds?.bottom ?? innerHeight)
    && box.right > Math.max(0, bounds?.left ?? 0) && box.left < Math.min(innerWidth, bounds?.right ?? innerWidth);
}

// Moves [data-flip] descendants from their old places when `key` changes. Other renders only record positions.
export function useFlip(container: RefObject<HTMLElement | null>, key: unknown) {
  const last = useRef<{ key: unknown; places: Map<string, { x: number; y: number }> }>(undefined);
  useLayoutEffect(() => {
    const node = container.current;
    if (!node) { last.current = undefined; return; }
    const origin = node.getBoundingClientRect();
    const places = new Map<string, { x: number; y: number }>();
    const previous = last.current;
    for (const item of node.querySelectorAll<HTMLElement>('[data-flip]')) {
      item.getAnimations().forEach(animation => { if (animation.id === 'flip') animation.cancel(); });
      const box = item.getBoundingClientRect();
      const place = { x: box.left - origin.left + node.scrollLeft, y: box.top - origin.top + node.scrollTop };
      const id = item.dataset.flip!;
      places.set(id, place);
      if (!previous || previous.key === key || box.top > innerHeight || box.bottom < 0) continue;
      const from = previous.places.get(id);
      // Items from far away fade in, so nothing flies across the whole page.
      if (!from || Math.hypot(from.x - place.x, from.y - place.y) > 700) play(item, { opacity: [0, 1] }, { id: 'flip', duration: 180, delay: 90 });
      else if (from.x !== place.x || from.y !== place.y) {
        play(item, { transform: [`translate(${from.x - place.x}px,${from.y - place.y}px)`, 'none'] }, { id: 'flip', duration: 320 });
      }
    }
    last.current = { key, places };
  });
}
