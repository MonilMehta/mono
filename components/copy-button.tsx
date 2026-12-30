'use client';

import { play, still, visible } from './motion';
import { useLayoutEffect, useRef, useEffect, useState, type ReactNode } from 'react';
import { Copy, Check, CircleAlert } from 'lucide-react';

export function drawTick(svg: SVGSVGElement | null, delay = 0) {
  if (!visible(svg)) return;
  return play(svg.querySelector('path'), { strokeDasharray: ['24', '24'], strokeDashoffset: [24, 0] },
    { delay, duration: 260 - delay });
}

interface CopyButtonProps {
  text: string | (() => string);
  className?: string;
  size?: number;
  title?: string;
  label?: string;
  icon?: ReactNode;
}

export function CopyButton({ text, className = '', size = 16, title = 'Copy', label, icon }: CopyButtonProps) {
  const [lastCopy, setLastCopy] = useState<{ source: typeof text; status: 'copied' | 'error' }>();
  const status = lastCopy?.source === text ? lastCopy.status : 'idle';

  useEffect(() => {
    if (!lastCopy) return;
    const timer = setTimeout(() => setLastCopy(undefined), 1800);
    return () => clearTimeout(timer);
  }, [lastCopy]);

  const copy = useRef<SVGSVGElement>(null);
  const check = useRef<SVGSVGElement>(null);
  const sheets = useRef<SVGSVGElement | null>(null);
  useLayoutEffect(() => {
    const svg = check.current;
    const overlay = sheets.current;
    sheets.current = null;
    if (status !== 'copied' || !visible(svg)) return;
    const tick = drawTick(svg, overlay ? 110 : 0);
    if (overlay) {
      overlay.setAttribute('aria-hidden', 'true');
      overlay.setAttribute('width', '24');
      overlay.setAttribute('height', '24');
      overlay.style.pointerEvents = 'none';
      svg.append(overlay);
      play(overlay.querySelector('rect'), { transform: ['none', 'translate(-6px,-6px)'] }, { duration: 110 });
      const fade = play(overlay, { opacity: [1, 0] }, { duration: 65, delay: 65 });
      if (fade) fade.onfinish = fade.oncancel = () => overlay.remove();
    }
    return () => { tick?.cancel(); overlay?.remove(); };
  }, [lastCopy, status]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text);
      if (!still() && visible(copy.current)) sheets.current = copy.current.cloneNode(true) as SVGSVGElement;
      setLastCopy({ source: text, status: 'copied' });
    } catch {
      setLastCopy({ source: text, status: 'error' });
    }
  }
  const feedback = status === 'copied' ? 'Copied' : 'Clipboard unavailable';

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`shrink-0 p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground ${className}`}
      title={status === 'idle' ? title : feedback}
    >
      {status === 'error' ? <CircleAlert size={size} /> : status === 'copied' ? <Check ref={check} size={size} className={label ? '' : 'text-accent'} /> : icon ?? <Copy ref={copy} size={size} />}
      {label && <span>{status === 'idle' ? label : feedback}</span>}
      {!label && status !== 'idle' && <span role="status" className="sr-only">{feedback}</span>}
    </button>
  );
}
