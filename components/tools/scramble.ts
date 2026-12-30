import { useRef, useState, type FormEvent } from 'react';
import { play, still, visible } from '@/components/motion';

export function useOutputAction() {
  const [action, setAction] = useState(0);
  const pending = useRef(false);
  function trigger() {
    pending.current = true;
    setAction(n => n + 1);
  }
  function consume() {
    const requested = pending.current;
    pending.current = false;
    return requested;
  }
  function capture(event: FormEvent) {
    if ((event.nativeEvent as InputEvent).inputType === 'insertFromPaste') trigger();
  }
  return { trigger, capture, action, consume };
}

export function cover(node: HTMLElement, duration: number) {
  const css = getComputedStyle(node);
  const layer = document.createElement('div');
  layer.ariaHidden = 'true';
  Object.assign(layer.style, {
    position: 'absolute', pointerEvents: 'none', userSelect: 'none', overflow: 'hidden',
    top: node.offsetTop + 'px', left: node.offsetLeft + 'px', width: node.clientWidth + 'px',
    height: node.clientHeight + 'px', fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight, lineHeight: css.lineHeight,
    letterSpacing: css.letterSpacing, color: css.color, padding: css.padding, tabSize: css.tabSize,
  });
  node.after(layer);
  const hide = play(node, { color: ['transparent', 'transparent'] }, { duration });
  function clear() {
    layer.remove();
    hide?.cancel();
    node.removeEventListener('scroll', clear);
    node.removeEventListener('pointerdown', clear);
  }
  node.addEventListener('scroll', clear);
  node.addEventListener('pointerdown', clear);
  if (hide) hide.onfinish = hide.oncancel = clear;
  else clear();
  return { layer, clear };
}

export function scramble(node: HTMLElement, output: string) {
  if (still() || output.length > 16000 || !visible(node) || node.scrollTop) return;
  const { layer, clear } = cover(node, 380);
  layer.style.whiteSpace = 'pre-wrap';
  layer.style.wordBreak = 'break-all';
  const head = output.slice(0, 400);
  const first = document.createTextNode('');
  layer.append(first, output.slice(400));
  const start = performance.now();
  let frame = 0;
  function step() {
    if (!layer.isConnected || still()) return clear();
    const done = (performance.now() - start) / 380 * head.length;
    first.data = head.replace(/[a-zA-Z0-9]/g, (char, index) => {
      if (index < done) return char;
      const base = char <= '9' ? 48 : char <= 'Z' ? 65 : 97;
      return String.fromCharCode(base + Math.floor(Math.random() * (base === 48 ? 10 : 26)));
    });
    if (done < head.length) frame = requestAnimationFrame(step);
  }
  step();
  return () => { cancelAnimationFrame(frame); clear(); };
}
